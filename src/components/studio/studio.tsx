"use client";

import { useEffect, useRef, useState } from "react";
import { Composer } from "@/components/composer";
import { uploadMediaFile, type PickedMedia } from "@/components/media-picker";
import { MAX_FILE_BYTES } from "@/lib/media";
import { drawFrame, extractAudio, outputSize, renderClip, type FrameMode, type RenderSettings } from "./render";
import { chunksToCues, SUBTITLE_STYLES, type Cue } from "./subtitles";

type Account = { id: string; title: string; platform: string };

const MAX_CLIP_SECONDS = 180;

type AsrState =
  | { phase: "idle" }
  | { phase: "download"; progress: number }
  | { phase: "audio" | "transcribing" }
  | { phase: "error"; message: string };

type RenderState =
  | { phase: "idle" }
  | { phase: "rendering"; progress: number }
  | { phase: "uploading" }
  | { phase: "done"; url: string; media: PickedMedia | null; error?: string };

export function Studio({
  accounts,
  userId,
  project,
  fontFamily,
}: {
  accounts: Account[];
  userId: string;
  project: { id: string; approval_required: boolean };
  fontFamily: string;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [range, setRange] = useState<[number, number]>([0, 0]);
  const [mode, setMode] = useState<FrameMode>("crop");
  const [offset, setOffset] = useState(0.5);
  const [cues, setCues] = useState<Cue[] | null>(null);
  const [subsOn, setSubsOn] = useState(true);
  const [styleId, setStyleId] = useState(SUBTITLE_STYLES[0].id);
  const [asr, setAsr] = useState<AsrState>({ phase: "idle" });
  const [render, setRender] = useState<RenderState>({ phase: "idle" });

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const workerRef = useRef<Worker | null>(null);

  const style = SUBTITLE_STYLES.find((s) => s.id === styleId)!;
  const [start, end] = range;
  const clipLength = end - start;
  const settings: RenderSettings = { mode, offset, cues: subsOn ? cues : null, style, fontFamily };

  // Предпросмотр: перерисовываем кадр при каждом кадре/перемотке исходного видео.
  const settingsRef = useRef(settings);
  const startRef = useRef(start);
  useEffect(() => {
    settingsRef.current = settings;
    startRef.current = start;
    paintPreview();
  });

  function paintPreview() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) return;
    const { w, h } = outputSize(settingsRef.current.mode, video.videoWidth, video.videoHeight);
    const scale = 480 / h;
    if (canvas.width !== Math.round(w * scale)) canvas.width = Math.round(w * scale);
    if (canvas.height !== 480) canvas.height = 480;
    drawFrame(canvas.getContext("2d")!, video, settingsRef.current, video.currentTime - startRef.current);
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

  // Шрифт субтитров должен загрузиться до первой отрисовки на холсте.
  useEffect(() => {
    document.fonts.load(`800 40px ${fontFamily}`).then(paintPreview, () => {});
  }, [fontFamily]);

  function pickFile(f: File | undefined) {
    if (!f) return;
    if (src) URL.revokeObjectURL(src);
    setFile(f);
    setSrc(URL.createObjectURL(f));
    setCues(null);
    setAsr({ phase: "idle" });
    setRender({ phase: "idle" });
  }

  function onLoaded() {
    const v = videoRef.current!;
    setDuration(v.duration);
    setRange([0, Math.min(v.duration, MAX_CLIP_SECONDS)]);
    setMode(v.videoWidth > v.videoHeight ? "crop" : "original");
  }

  function setStart(t: number) {
    const s = clamp(t, 0, end - 0.5);
    setRange([s, Math.min(end, s + MAX_CLIP_SECONDS)]);
    seek(s);
  }

  function setEnd(t: number) {
    const e = clamp(t, start + 0.5, Math.min(duration, start + MAX_CLIP_SECONDS));
    setRange([start, e]);
    seek(e);
  }

  function seek(t: number) {
    if (videoRef.current) videoRef.current.currentTime = t;
  }

  function playClip() {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = start;
    v.play();
    const stopAtEnd = () => {
      if (v.currentTime >= end) {
        v.pause();
        v.removeEventListener("timeupdate", stopAtEnd);
      }
    };
    v.addEventListener("timeupdate", stopAtEnd);
  }

  async function transcribe() {
    if (!file) return;
    setAsr({ phase: "audio" });
    let audio: Float32Array;
    try {
      audio = await extractAudio(file, start, end);
    } catch {
      setAsr({ phase: "error", message: "Не удалось достать звук из видео. Попробуйте другой файл (MP4)." });
      return;
    }

    workerRef.current ??= new Worker(new URL("./whisper.worker.ts", import.meta.url), { type: "module" });
    const worker = workerRef.current;
    const clipStart = start;
    worker.onmessage = (e) => {
      const msg = e.data;
      if (msg.type === "download") setAsr({ phase: "download", progress: msg.progress });
      if (msg.type === "transcribing") setAsr({ phase: "transcribing" });
      if (msg.type === "error") setAsr({ phase: "error", message: `Распознавание не удалось: ${msg.message}` });
      if (msg.type === "result") {
        setCues(chunksToCues(msg.chunks, end - clipStart));
        setSubsOn(true);
        setAsr({ phase: "idle" });
      }
    };
    worker.postMessage({ audio, language: "russian" }, [audio.buffer]);
  }

  function updateCue(id: string, text: string) {
    setCues((prev) => prev?.map((c) => (c.id === id ? { ...c, text } : c)) ?? null);
  }

  async function createClip() {
    if (!src) return;
    videoRef.current?.pause();
    setRender({ phase: "rendering", progress: 0 });
    try {
      const { blob, ext } = await renderClip(src, start, end, settings, (p) =>
        setRender({ phase: "rendering", progress: p }),
      );
      const url = URL.createObjectURL(blob);
      if (blob.size > MAX_FILE_BYTES) {
        setRender({ phase: "done", url, media: null, error: "Клип больше 50 МБ — сократите его, чтобы опубликовать." });
        return;
      }
      setRender({ phase: "uploading" });
      const id = crypto.randomUUID();
      const clipFile = new File([blob], `clip-${id}.${ext}`, { type: blob.type });
      const item = await uploadMediaFile(clipFile, userId, id, "video", url);
      setRender({ phase: "done", url, media: { id, previewUrl: url, name: clipFile.name, status: "ready", item } });
    } catch (err) {
      console.error(err);
      setRender({ phase: "idle" });
      alert("Не удалось создать клип. Попробуйте ещё раз или другой браузер (лучше всего Chrome).");
    }
  }

  const busy = render.phase === "rendering" || render.phase === "uploading";

  if (!src) {
    return (
      <label className="card flex cursor-pointer flex-col items-center justify-center gap-2 border-dashed p-12 text-center hover:border-accent">
        <span className="text-4xl">🎬</span>
        <span className="font-semibold">Выберите видео</span>
        <span className="text-sm text-muted">MP4, MOV или WebM. Файл обрабатывается у вас в браузере и никуда не уходит, пока вы не создадите клип.</span>
        <input type="file" accept="video/*" className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} />
      </label>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[1fr_auto]">
        <section className="card space-y-4 p-5">
          <video
            ref={videoRef}
            src={src}
            controls
            playsInline
            onLoadedMetadata={onLoaded}
            className="max-h-[360px] w-full rounded-lg bg-black"
          />
          {duration > 0 && (
            <div className="space-y-3">
              <h2 className="font-semibold">1. Отрезок</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <TimeControl label="Начало" value={start} max={duration} onChange={setStart} onNow={() => setStart(videoRef.current?.currentTime ?? 0)} />
                <TimeControl label="Конец" value={end} max={duration} onChange={setEnd} onNow={() => setEnd(videoRef.current?.currentTime ?? duration)} />
              </div>
              <p className="text-sm text-muted">
                Длина клипа: <span className="font-medium text-foreground">{fmt(clipLength)}</span>
                {duration > MAX_CLIP_SECONDS && ` (максимум ${MAX_CLIP_SECONDS / 60} мин)`}
                <button type="button" onClick={playClip} className="ml-3 font-medium text-accent hover:underline">▶ Просмотреть отрезок</button>
              </p>
            </div>
          )}

          <div className="space-y-3">
            <h2 className="font-semibold">2. Формат</h2>
            <div className="flex flex-wrap gap-2">
              {([
                ["crop", "9:16 — обрезать"],
                ["blur", "9:16 — с размытым фоном"],
                ["original", "Как в оригинале"],
              ] as [FrameMode, string][]).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setMode(value)}
                  className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${mode === value ? "border-accent bg-accent-soft" : "border-border hover:border-foreground/30"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            {mode === "crop" && (
              <label className="block text-sm">
                <span className="text-muted">Что оставить в кадре: левее ↔ правее</span>
                <input type="range" min={0} max={1} step={0.01} value={offset} onChange={(e) => setOffset(Number(e.target.value))} className="mt-1 w-full accent-[var(--accent)]" />
              </label>
            )}
          </div>

          <div className="space-y-3">
            <h2 className="font-semibold">3. Субтитры</h2>
            {!cues ? (
              <div className="space-y-2">
                <button type="button" onClick={transcribe} disabled={asr.phase !== "idle" && asr.phase !== "error"} className="btn-secondary">
                  {asr.phase === "download"
                    ? `Скачиваем модель распознавания… ${Math.round(asr.progress)}%`
                    : asr.phase === "audio"
                      ? "Достаём звук…"
                      : asr.phase === "transcribing"
                        ? "Распознаём речь…"
                        : "Распознать речь и сделать субтитры"}
                </button>
                {asr.phase === "idle" && (
                  <p className="text-xs text-muted">Первый раз скачается модель (~80 МБ), дальше — мгновенно. Распознаётся отрезок, выбранный выше.</p>
                )}
                {asr.phase === "error" && <p className="text-sm text-danger">{asr.message}</p>}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="mr-2 flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={subsOn} onChange={(e) => setSubsOn(e.target.checked)} className="accent-[var(--accent)]" />
                    Показывать
                  </label>
                  {SUBTITLE_STYLES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setStyleId(s.id)}
                      className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${styleId === s.id ? "border-accent bg-accent-soft" : "border-border hover:border-foreground/30"}`}
                    >
                      {s.label}
                    </button>
                  ))}
                  <button type="button" onClick={() => setCues(null)} className="ml-auto text-sm text-muted hover:text-danger">Распознать заново</button>
                </div>
                <ul className="max-h-64 space-y-1 overflow-y-auto pr-1">
                  {cues.map((c) => (
                    <li key={c.id} className="flex items-center gap-2">
                      <button type="button" onClick={() => seek(start + c.start)} className="w-12 shrink-0 text-left text-xs tabular-nums text-muted hover:text-accent">
                        {fmt(c.start)}
                      </button>
                      <input value={c.text} onChange={(e) => updateCue(c.id, e.target.value)} className="input py-1" />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>

        <aside className="space-y-3">
          <h2 className="font-semibold">Предпросмотр</h2>
          <canvas ref={canvasRef} width={270} height={480} className="rounded-lg border border-border bg-black" />
          <p className="max-w-[270px] text-xs text-muted">Запустите видео слева — здесь будет видно, как выглядит клип.</p>
        </aside>
      </div>

      <section className="card space-y-4 p-5">
        <h2 className="font-semibold">4. Создать клип</h2>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={createClip} disabled={busy || clipLength <= 0} className="btn-primary">
            {render.phase === "rendering"
              ? `Создаём… ${Math.round(render.progress * 100)}%`
              : render.phase === "uploading"
                ? "Сохраняем…"
                : "Создать клип"}
          </button>
          <label className="btn-secondary cursor-pointer">
            Другое видео
            <input type="file" accept="video/*" className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} disabled={busy} />
          </label>
        </div>
        {render.phase === "rendering" && (
          <p className="text-xs text-muted">Клип записывается в реальном времени ({fmt(clipLength)}). Не закрывайте и не сворачивайте вкладку.</p>
        )}
        {render.phase === "done" && (
          <div className="grid gap-6 lg:grid-cols-[auto_1fr]">
            <div className="space-y-2">
              <video src={render.url} controls playsInline className="max-h-[420px] rounded-lg bg-black" />
              <a href={render.url} download={render.media?.name ?? "clip"} className="link text-sm">Скачать клип</a>
            </div>
            <div>
              {render.error && <p className="mb-3 text-sm text-danger">{render.error}</p>}
              {render.media && accounts.length > 0 && (
                <Composer key={render.media.id} accounts={accounts} userId={userId} project={project} initialMedia={[render.media]} historyOnPage={false} />
              )}
              {render.media && accounts.length === 0 && (
                <p className="text-sm text-muted">Клип сохранён. Подключите канал в «Аккаунтах», чтобы опубликовать его.</p>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function TimeControl({ label, value, max, onChange, onNow }: { label: string; value: number; max: number; onChange: (t: number) => void; onNow: () => void }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium">{label}: <span className="tabular-nums">{fmt(value)}</span></span>
        <button type="button" onClick={onNow} className="text-accent hover:underline">= текущий кадр</button>
      </div>
      <input type="range" min={0} max={max} step={0.1} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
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
