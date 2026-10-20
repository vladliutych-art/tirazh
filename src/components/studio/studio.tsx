"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { savePost } from "@/app/app/actions";
import { saveProjectLogo, type LogoSettings } from "@/app/app/studio/actions";
import { uploadMediaFile } from "@/components/media-picker";
import { MAX_FILE_BYTES, MEDIA_BUCKET } from "@/lib/media";
import { createClient } from "@/lib/supabase/client";
import {
  decodeMusic,
  drawFrame,
  extractAudio,
  outputSize,
  renderClip,
  renderCover,
  type FrameMode,
  type LogoOverlay,
  type RenderSettings,
} from "./render";
import { chunksToCues, SUBTITLE_STYLES, type Cue } from "./subtitles";

const MAX_CLIP_SECONDS = 180;
const MAX_CLIPS = 20;
const DEFAULT_CLIP_SECONDS = 15;

type AsrState =
  | { phase: "idle" }
  | { phase: "queued" | "audio" | "transcribing" }
  | { phase: "download"; progress: number }
  | { phase: "error"; message: string };

type Cover = { mode: "frame"; time: number } | { mode: "image"; file: File; url: string } | null;

type ClipResult =
  | { status: "waiting" }
  | { status: "rendering"; progress: number }
  | { status: "uploading" }
  | { status: "done"; url: string; postId: string }
  | { status: "error"; message: string };

type Clip = {
  id: string;
  start: number;
  end: number;
  cues: Cue[] | null;
  asr: AsrState;
  cover: Cover;
  result?: ClipResult;
};

type Props = {
  userId: string;
  project: { id: string; approval_required: boolean };
  logo: { url: string; path: string; settings: LogoSettings } | null;
  fontFamily: string;
};

export function Studio({ userId, project, logo: savedLogo, fontFamily }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [clips, setClips] = useState<Clip[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  const [mode, setMode] = useState<FrameMode>("crop");
  const [offset, setOffset] = useState(0.5);
  const [subsOn, setSubsOn] = useState(true);
  const [styleId, setStyleId] = useState(SUBTITLE_STYLES[0].id);

  const [music, setMusic] = useState<{ name: string; buffer: AudioBuffer } | null>(null);
  const [musicVolume, setMusicVolume] = useState(0.35);
  const [videoVolume, setVideoVolume] = useState(1);
  const [musicError, setMusicError] = useState<string | null>(null);

  const [logoUrl, setLogoUrl] = useState(savedLogo?.url ?? null);
  const [logoPath, setLogoPath] = useState(savedLogo?.path ?? null);
  const [logoSettings, setLogoSettings] = useState<LogoSettings>(savedLogo?.settings ?? { corner: "tr", size: 0.18, opacity: 0.9 });
  const [logoImage, setLogoImage] = useState<HTMLImageElement | null>(null);
  const [logoBusy, setLogoBusy] = useState(false);

  const [batch, setBatch] = useState<"idle" | "running" | "done">("idle");

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const asrQueue = useRef<Promise<void>>(Promise.resolve());

  const active = clips.find((c) => c.id === activeId) ?? null;
  const style = SUBTITLE_STYLES.find((s) => s.id === styleId)!;
  const logoOverlay: LogoOverlay | null = logoUrl && logoImage ? { image: logoImage, ...logoSettings } : null;

  function settingsFor(clip: Clip | null): RenderSettings {
    return { mode, offset, cues: subsOn ? clip?.cues ?? null : null, style, fontFamily, logo: logoOverlay };
  }

  // --- предпросмотр: перерисовываем при каждом кадре и любом изменении настроек ---
  const previewRef = useRef({ settings: settingsFor(active), start: active?.start ?? 0 });
  useEffect(() => {
    previewRef.current = { settings: settingsFor(active), start: active?.start ?? 0 };
    paintPreview();
  });

  function paintPreview() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) return;
    const { settings, start } = previewRef.current;
    const { w, h } = outputSize(settings.mode, video.videoWidth, video.videoHeight);
    const scale = 480 / h;
    if (canvas.width !== Math.round(w * scale)) canvas.width = Math.round(w * scale);
    if (canvas.height !== 480) canvas.height = 480;
    drawFrame(canvas.getContext("2d")!, video, settings, video.currentTime - start);
  }

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let handle = 0;
    const loop = () => {
      paintPreview();
      handle = video.requestVideoFrameCallback(loop);
    };
    handle = video.requestVideoFrameCallback(loop);
    const onSeeked = () => paintPreview();
    video.addEventListener("seeked", onSeeked);
    return () => {
      video.cancelVideoFrameCallback(handle);
      video.removeEventListener("seeked", onSeeked);
    };
  }, [src]);

  useEffect(() => () => workerRef.current?.terminate(), []);

  useEffect(() => {
    document.fonts.load(`800 40px ${fontFamily}`).then(paintPreview, () => {});
  }, [fontFamily]);

  // Логотип как картинка для холста (crossOrigin — чтобы холст можно было записывать).
  useEffect(() => {
    if (!logoUrl) return;
    let alive = true;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (alive) setLogoImage(img);
    };
    img.src = logoUrl;
    return () => {
      alive = false;
    };
  }, [logoUrl]);

  // --- видео и клипы ---

  function pickFile(f: File | undefined) {
    if (!f) return;
    if (src) URL.revokeObjectURL(src);
    setFile(f);
    setSrc(URL.createObjectURL(f));
    setClips([]);
    setActiveId(null);
    setBatch("idle");
  }

  function onLoaded() {
    const v = videoRef.current!;
    setDuration(v.duration);
    setMode(v.videoWidth > v.videoHeight ? "crop" : "original");
    const first = newClip(0, Math.min(v.duration, DEFAULT_CLIP_SECONDS));
    setClips([first]);
    setActiveId(first.id);
  }

  function updateClip(id: string, patch: Partial<Clip> | ((c: Clip) => Partial<Clip>)) {
    setClips((prev) => prev.map((c) => (c.id === id ? { ...c, ...(typeof patch === "function" ? patch(c) : patch) } : c)));
  }

  function addClip() {
    if (clips.length >= MAX_CLIPS) return;
    const now = videoRef.current?.currentTime ?? 0;
    const start = Math.min(now, Math.max(0, duration - 1));
    const clip = newClip(start, Math.min(duration, start + DEFAULT_CLIP_SECONDS));
    setClips((prev) => [...prev, clip]);
    setActiveId(clip.id);
    setBatch("idle");
  }

  function removeClip(id: string) {
    const next = clips.filter((c) => c.id !== id);
    setClips(next);
    if (id === activeId) setActiveId(next[0]?.id ?? null);
  }

  function setStart(t: number) {
    if (!active) return;
    const s = clamp(t, 0, active.end - 0.5);
    // Смена отрезка сбрасывает субтитры: они распознаны для старого куска.
    updateClip(active.id, { start: s, end: Math.min(active.end, s + MAX_CLIP_SECONDS), cues: null, asr: { phase: "idle" } });
    seek(s);
  }

  function setEnd(t: number) {
    if (!active) return;
    const e = clamp(t, active.start + 0.5, Math.min(duration, active.start + MAX_CLIP_SECONDS));
    updateClip(active.id, { end: e, cues: null, asr: { phase: "idle" } });
    seek(e);
  }

  function seek(t: number) {
    if (videoRef.current) videoRef.current.currentTime = t;
  }

  function playClip() {
    const v = videoRef.current;
    if (!v || !active) return;
    const end = active.end;
    v.currentTime = active.start;
    v.play();
    const stopAtEnd = () => {
      if (v.currentTime >= end) {
        v.pause();
        v.removeEventListener("timeupdate", stopAtEnd);
      }
    };
    v.addEventListener("timeupdate", stopAtEnd);
  }

  // --- субтитры: очередь распознавания, один клип за раз ---

  function transcribe(clip: Clip) {
    if (!file) return;
    updateClip(clip.id, { asr: { phase: "queued" } });
    asrQueue.current = asrQueue.current.then(() => transcribeNow(clip));
  }

  function transcribeAll() {
    clips.filter((c) => !c.cues && (c.asr.phase === "idle" || c.asr.phase === "error")).forEach(transcribe);
  }

  async function transcribeNow(clip: Clip) {
    updateClip(clip.id, { asr: { phase: "audio" } });
    let audio: Float32Array;
    try {
      audio = await extractAudio(file!, clip.start, clip.end);
    } catch {
      updateClip(clip.id, { asr: { phase: "error", message: "Не удалось достать звук из видео." } });
      return;
    }
    workerRef.current ??= new Worker(new URL("./whisper.worker.ts", import.meta.url), { type: "module" });
    const worker = workerRef.current;
    await new Promise<void>((resolve) => {
      worker.onmessage = (e) => {
        const msg = e.data;
        if (msg.type === "download") updateClip(clip.id, { asr: { phase: "download", progress: msg.progress } });
        if (msg.type === "transcribing") updateClip(clip.id, { asr: { phase: "transcribing" } });
        if (msg.type === "error") {
          updateClip(clip.id, { asr: { phase: "error", message: `Распознавание не удалось: ${msg.message}` } });
          resolve();
        }
        if (msg.type === "result") {
          updateClip(clip.id, { cues: chunksToCues(msg.chunks, clip.end - clip.start), asr: { phase: "idle" } });
          resolve();
        }
      };
      worker.postMessage({ audio, language: "russian" }, [audio.buffer]);
    });
  }

  function updateCue(clipId: string, cueId: string, text: string) {
    updateClip(clipId, (c) => ({ cues: c.cues?.map((q) => (q.id === cueId ? { ...q, text } : q)) ?? null }));
  }

  // --- обложка ---

  function coverFromCurrentFrame() {
    if (!active) return;
    const t = clamp(videoRef.current?.currentTime ?? active.start, active.start, active.end);
    updateClip(active.id, { cover: { mode: "frame", time: t } });
  }

  function coverFromImage(f: File | undefined) {
    if (!f || !active) return;
    updateClip(active.id, { cover: { mode: "image", file: f, url: URL.createObjectURL(f) } });
  }

  // --- музыка ---

  async function pickMusic(f: File | undefined) {
    if (!f) return;
    setMusicError(null);
    try {
      setMusic({ name: f.name, buffer: await decodeMusic(f) });
    } catch {
      setMusicError("Не удалось прочитать трек. Попробуйте MP3 или M4A.");
    }
  }

  // --- логотип проекта ---

  async function pickLogo(f: File | undefined) {
    if (!f) return;
    setLogoBusy(true);
    const ext = f.type === "image/png" ? "png" : f.type === "image/webp" ? "webp" : "jpg";
    const path = `${userId}/logo-${project.id}-${crypto.randomUUID()}.${ext}`;
    const { error } = await createClient().storage.from(MEDIA_BUCKET).upload(path, f, { contentType: f.type });
    if (!error) {
      await saveProjectLogo(project.id, path, logoSettings);
      setLogoPath(path);
      setLogoImage(null);
      setLogoUrl(URL.createObjectURL(f));
    }
    setLogoBusy(false);
  }

  async function removeLogo() {
    setLogoBusy(true);
    await saveProjectLogo(project.id, null, logoSettings);
    setLogoPath(null);
    setLogoUrl(null);
    setLogoImage(null);
    setLogoBusy(false);
  }

  // --- пакетное создание: каждый клип → черновик в проекте ---

  async function createAll() {
    if (!src || !clips.length) return;
    videoRef.current?.pause();
    setBatch("running");
    if (logoPath) saveProjectLogo(project.id, logoPath, logoSettings);
    setClips((prev) => prev.map((c) => ({ ...c, result: { status: "waiting" } })));

    for (const clip of clips) {
      const settings = settingsFor(clip);
      try {
        updateClip(clip.id, { result: { status: "rendering", progress: 0 } });
        const { blob, ext } = await renderClip(
          src,
          clip.start,
          clip.end,
          settings,
          { videoVolume, music: music ? { buffer: music.buffer, volume: musicVolume } : null },
          (p: number) => updateClip(clip.id, { result: { status: "rendering", progress: p } }),
        );
        if (blob.size > MAX_FILE_BYTES) throw new Error("Клип больше 50 МБ — сократите его.");

        updateClip(clip.id, { result: { status: "uploading" } });
        const id = crypto.randomUUID();
        const url = URL.createObjectURL(blob);
        const item = await uploadMediaFile(new File([blob], `clip-${id}.${ext}`, { type: blob.type }), userId, id, "video", url);

        // Обложка: выбранный кадр (с логотипом и субтитрами) или своя картинка.
        const coverBlob =
          clip.cover?.mode === "image"
            ? clip.cover.file
            : clip.cover?.mode === "frame"
              ? await renderCover(src, clip.cover.time, clip.start, settings)
              : null;
        if (coverBlob) {
          const coverPath = `${userId}/${id}-cover.jpg`;
          const { error } = await createClient()
            .storage.from(MEDIA_BUCKET)
            .upload(coverPath, coverBlob, { contentType: coverBlob.type || "image/jpeg" });
          if (!error) item.cover = coverPath;
        }

        const form = new FormData();
        form.set("intent", "draft");
        form.set("project_id", project.id);
        form.set("text", "");
        form.set("texts", "{}");
        form.set("media", JSON.stringify([item]));
        const saved = await savePost(undefined, form);
        if (!saved?.postId) throw new Error(saved?.error ?? "Не удалось сохранить черновик.");
        updateClip(clip.id, { result: { status: "done", url, postId: saved.postId } });
      } catch (err) {
        updateClip(clip.id, { result: { status: "error", message: err instanceof Error ? err.message : "Не удалось создать клип." } });
      }
    }
    setBatch("done");
  }

  const running = batch === "running";

  if (!src) {
    return (
      <label className="card flex cursor-pointer flex-col items-center justify-center gap-2 border-dashed p-12 text-center hover:border-accent">
        <span className="text-4xl">🎬</span>
        <span className="font-semibold">Выберите видео</span>
        <span className="text-sm text-muted">
          MP4, MOV или WebM. Из одного видео можно нарезать сразу несколько клипов — каждый станет черновиком.
        </span>
        <input type="file" accept="video/*" className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} />
      </label>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[1fr_auto]">
        <div className="space-y-6">
          <section className="card space-y-4 p-5">
            <video ref={videoRef} src={src} controls playsInline onLoadedMetadata={onLoaded} className="max-h-[360px] w-full rounded-lg bg-black" />

            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="mr-2 font-semibold">1. Клипы</h2>
                {clips.map((c, i) => (
                  <span
                    key={c.id}
                    className={`inline-flex items-center rounded-lg border text-sm ${c.id === activeId ? "border-accent bg-accent-soft font-medium" : "border-border"}`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveId(c.id);
                        seek(c.start);
                      }}
                      className="py-1 pl-2.5 pr-1.5"
                    >
                      Клип {i + 1} <span className="tabular-nums text-muted">{fmt(c.start)}–{fmt(c.end)}</span>
                      {c.cues && " · CC"}
                    </button>
                    {clips.length > 1 && (
                      <button type="button" onClick={() => removeClip(c.id)} aria-label={`Удалить клип ${i + 1}`} className="px-1.5 py-1 text-muted hover:text-danger">
                        ×
                      </button>
                    )}
                  </span>
                ))}
                <button
                  type="button"
                  onClick={addClip}
                  disabled={clips.length >= MAX_CLIPS || running}
                  className="rounded-lg border border-dashed border-border px-2.5 py-1 text-sm font-medium text-accent hover:border-accent"
                >
                  + Добавить клип
                </button>
              </div>
              <p className="text-xs text-muted">
                «+ Добавить клип» начинает новый клип с текущего места видео. Отрезок, субтитры и обложка настраиваются для выбранного клипа.
              </p>

              {active && duration > 0 && (
                <div className="space-y-3 rounded-lg border border-border p-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <TimeControl label="Начало" value={active.start} max={duration} onChange={setStart} onNow={() => setStart(videoRef.current?.currentTime ?? 0)} />
                    <TimeControl label="Конец" value={active.end} max={duration} onChange={setEnd} onNow={() => setEnd(videoRef.current?.currentTime ?? duration)} />
                  </div>
                  <p className="text-sm text-muted">
                    Длина: <span className="font-medium text-foreground">{fmt(active.end - active.start)}</span>
                    <button type="button" onClick={playClip} className="ml-3 font-medium text-accent hover:underline">▶ Просмотреть</button>
                  </p>

                  <ClipSubtitles
                    clip={active}
                    onTranscribe={() => transcribe(active)}
                    onCue={(cueId, text) => updateCue(active.id, cueId, text)}
                    onSeek={(t) => seek(active.start + t)}
                    onReset={() => updateClip(active.id, { cues: null, asr: { phase: "idle" } })}
                  />

                  <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-sm">
                    <span className="font-medium">Обложка:</span>
                    <span className="text-muted">
                      {active.cover?.mode === "frame" ? `кадр ${fmt(active.cover.time)}` : active.cover?.mode === "image" ? active.cover.file.name : "не выбрана"}
                    </span>
                    <button type="button" onClick={coverFromCurrentFrame} className="font-medium text-accent hover:underline">= текущий кадр</button>
                    <label className="cursor-pointer font-medium text-accent hover:underline">
                      своя картинка
                      <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => coverFromImage(e.target.files?.[0])} />
                    </label>
                    {active.cover && (
                      <button type="button" onClick={() => updateClip(active.id, { cover: null })} className="text-muted hover:text-danger">убрать</button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>

          <section className="card space-y-5 p-5">
            <div className="space-y-3">
              <h2 className="font-semibold">2. Формат</h2>
              <div className="flex flex-wrap gap-2">
                {([
                  ["crop", "9:16 — обрезать"],
                  ["blur", "9:16 — с размытым фоном"],
                  ["original", "Как в оригинале"],
                ] as [FrameMode, string][]).map(([value, label]) => (
                  <Chip key={value} active={mode === value} onClick={() => setMode(value)}>{label}</Chip>
                ))}
              </div>
              {mode === "crop" && (
                <label className="block text-sm">
                  <span className="text-muted">Что оставить в кадре: левее ↔ правее</span>
                  <input type="range" min={0} max={1} step={0.01} value={offset} onChange={(e) => setOffset(Number(e.target.value))} className="range mt-1 w-full" />
                </label>
              )}
            </div>

            <div className="space-y-3 border-t border-border pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="mr-2 font-semibold">3. Субтитры</h2>
                <label className="mr-2 flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={subsOn} onChange={(e) => setSubsOn(e.target.checked)} className="accent-[var(--accent)]" />
                  Показывать
                </label>
                {SUBTITLE_STYLES.map((s) => (
                  <Chip key={s.id} active={styleId === s.id} onClick={() => setStyleId(s.id)}>{s.label}</Chip>
                ))}
              </div>
              {clips.length > 1 && (
                <button type="button" onClick={transcribeAll} className="btn-secondary">Распознать речь во всех клипах</button>
              )}
            </div>

            <div className="space-y-3 border-t border-border pt-4">
              <h2 className="font-semibold">4. Музыка</h2>
              {music ? (
                <div className="space-y-2">
                  <p className="text-sm">
                    🎵 {music.name}
                    <button type="button" onClick={() => setMusic(null)} className="ml-3 text-muted hover:text-danger">убрать</button>
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Slider label="Громкость музыки" value={musicVolume} onChange={setMusicVolume} />
                    <Slider label="Звук видео" value={videoVolume} onChange={setVideoVolume} />
                  </div>
                </div>
              ) : (
                <label className="btn-secondary cursor-pointer">
                  Добавить трек (MP3, M4A)
                  <input type="file" accept="audio/*" className="hidden" onChange={(e) => pickMusic(e.target.files?.[0])} />
                </label>
              )}
              {musicError && <p className="text-sm text-danger">{musicError}</p>}
              <p className="text-xs text-muted">
                Музыка слышна только в готовом клипе. Используйте треки, на которые у вас есть права: за чужую музыку VK и YouTube могут заблокировать ролик.
              </p>
            </div>

            <div className="space-y-3 border-t border-border pt-4">
              <h2 className="font-semibold">5. Логотип проекта</h2>
              {logoUrl ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-muted">Угол:</span>
                    {([
                      ["tl", "↖"],
                      ["tr", "↗"],
                      ["bl", "↙"],
                      ["br", "↘"],
                    ] as [LogoSettings["corner"], string][]).map(([c, label]) => (
                      <Chip key={c} active={logoSettings.corner === c} onClick={() => setLogoSettings((s) => ({ ...s, corner: c }))}>{label}</Chip>
                    ))}
                    <label className="ml-2 cursor-pointer font-medium text-accent hover:underline">
                      заменить
                      <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => pickLogo(e.target.files?.[0])} />
                    </label>
                    <button type="button" onClick={removeLogo} disabled={logoBusy} className="text-muted hover:text-danger">убрать</button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Slider label="Размер" value={logoSettings.size} min={0.08} max={0.4} onChange={(v) => setLogoSettings((s) => ({ ...s, size: v }))} />
                    <Slider label="Непрозрачность" value={logoSettings.opacity} min={0.2} max={1} onChange={(v) => setLogoSettings((s) => ({ ...s, opacity: v }))} />
                  </div>
                </div>
              ) : (
                <label className="btn-secondary cursor-pointer">
                  {logoBusy ? "Загружаем…" : "Загрузить логотип (лучше PNG с прозрачным фоном)"}
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={logoBusy} onChange={(e) => pickLogo(e.target.files?.[0])} />
                </label>
              )}
              <p className="text-xs text-muted">Логотип и его положение запоминаются для этого проекта.</p>
            </div>
          </section>
        </div>

        <aside className="space-y-3 lg:sticky lg:top-4 lg:self-start">
          <h2 className="font-semibold">Предпросмотр</h2>
          <canvas ref={canvasRef} width={270} height={480} className="rounded-lg border border-border bg-black" />
          <p className="max-w-[270px] text-xs text-muted">Запустите видео слева — здесь видно, как выглядит выбранный клип.</p>
        </aside>
      </div>

      <section className="card space-y-4 p-5">
        <h2 className="font-semibold">6. Создать клипы</h2>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={createAll} disabled={running || !clips.length} className="btn-primary">
            {running ? "Создаём…" : clips.length > 1 ? `Создать все клипы (${clips.length})` : "Создать клип"}
          </button>
          <label className="btn-secondary cursor-pointer">
            Другое видео
            <input type="file" accept="video/*" className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} disabled={running} />
          </label>
        </div>
        <p className="text-xs text-muted">
          Клипы записываются по очереди в реальном времени — не закрывайте и не сворачивайте вкладку. Каждый готовый клип сохраняется черновиком в проекте.
        </p>

        {clips.some((c) => c.result) && (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {clips.map((c, i) => (
              <li key={c.id} className="rounded-lg border border-border p-3 text-sm">
                <p className="font-medium">
                  Клип {i + 1} <span className="font-normal text-muted">{fmt(c.start)}–{fmt(c.end)}</span>
                </p>
                <ResultView result={c.result} />
              </li>
            ))}
          </ul>
        )}
        {batch === "done" && (
          <p className="text-sm text-success">
            Готово! Клипы лежат в <Link href="/app" className="link">черновиках</Link> — откройте каждый, добавьте текст и запланируйте в{" "}
            <Link href="/app/calendar" className="link">календаре</Link>.
            {project.approval_required && " В этом проекте их нужно будет отправить клиенту на согласование."}
          </p>
        )}
      </section>
    </div>
  );
}

function newClip(start: number, end: number): Clip {
  return { id: crypto.randomUUID(), start, end, cues: null, asr: { phase: "idle" }, cover: null };
}

function ClipSubtitles({
  clip,
  onTranscribe,
  onCue,
  onSeek,
  onReset,
}: {
  clip: Clip;
  onTranscribe: () => void;
  onCue: (cueId: string, text: string) => void;
  onSeek: (t: number) => void;
  onReset: () => void;
}) {
  const a = clip.asr;
  if (!clip.cues) {
    return (
      <div className="space-y-1">
        <button type="button" onClick={onTranscribe} disabled={a.phase !== "idle" && a.phase !== "error"} className="btn-secondary">
          {a.phase === "queued"
            ? "В очереди на распознавание…"
            : a.phase === "download"
              ? `Скачиваем модель распознавания… ${Math.round(a.progress)}%`
              : a.phase === "audio"
                ? "Достаём звук…"
                : a.phase === "transcribing"
                  ? "Распознаём речь…"
                  : "Распознать речь в этом клипе"}
        </button>
        {a.phase === "idle" && <p className="text-xs text-muted">Первый раз скачается модель (~80 МБ), дальше — быстро.</p>}
        {a.phase === "error" && <p className="text-sm text-danger">{a.message}</p>}
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <div className="flex items-center text-sm">
        <span className="font-medium">Субтитры клипа</span>
        <button type="button" onClick={onReset} className="ml-auto text-muted hover:text-danger">Распознать заново</button>
      </div>
      <ul className="max-h-56 space-y-1 overflow-y-auto pr-1">
        {clip.cues.map((c) => (
          <li key={c.id} className="flex items-center gap-2">
            <button type="button" onClick={() => onSeek(c.start)} className="w-12 shrink-0 text-left text-xs tabular-nums text-muted hover:text-accent">
              {fmt(c.start)}
            </button>
            <input value={c.text} onChange={(e) => onCue(c.id, e.target.value)} className="input py-1" />
          </li>
        ))}
      </ul>
    </div>
  );
}

function ResultView({ result }: { result?: ClipResult }) {
  if (!result || result.status === "waiting") return <p className="mt-1 text-muted">В очереди…</p>;
  if (result.status === "rendering") return <p className="mt-1 text-muted">Записываем… {Math.round(result.progress * 100)}%</p>;
  if (result.status === "uploading") return <p className="mt-1 text-muted">Сохраняем…</p>;
  if (result.status === "error") return <p className="mt-1 text-danger">{result.message}</p>;
  return (
    <div className="mt-2 space-y-2">
      <video src={result.url} controls playsInline className="max-h-64 w-full rounded-md bg-black" />
      <div className="flex gap-3">
        <Link href={`/app/posts/${result.postId}`} className="link">Открыть черновик →</Link>
        <a href={result.url} download className="text-muted hover:text-foreground">Скачать</a>
      </div>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${active ? "border-accent bg-accent-soft" : "border-border hover:border-foreground/30"}`}
    >
      {children}
    </button>
  );
}

function Slider({ label, value, onChange, min = 0, max = 1 }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  return (
    <label className="block text-sm">
      <span className="text-muted">{label}: {Math.round(((value - min) / (max - min)) * 100)}%</span>
      <input type="range" min={min} max={max} step={0.01} value={value} onChange={(e) => onChange(Number(e.target.value))} className="range mt-1 w-full" />
    </label>
  );
}

function TimeControl({ label, value, max, onChange, onNow }: { label: string; value: number; max: number; onChange: (t: number) => void; onNow: () => void }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium">
          {label}: <span className="tabular-nums">{fmt(value)}</span>
        </span>
        <button type="button" onClick={onNow} className="text-accent hover:underline">= текущий кадр</button>
      </div>
      <input type="range" min={0} max={max} step={0.1} value={value} onChange={(e) => onChange(Number(e.target.value))} className="range w-full" />
    </div>
  );
}

function clamp(n: number, min: number, max: number) {
  return Math.min(Math.max(n, min), max);
}

function fmt(t: number) {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}
