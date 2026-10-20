// Отрисовка кадра клипа и запись результата встроенным кодировщиком браузера.
import { cueAt, drawSubtitle, type Cue, type SubtitleStyle } from "./subtitles";

export type FrameMode = "crop" | "blur" | "original";

export type LogoOverlay = {
  image: HTMLImageElement;
  corner: "tl" | "tr" | "bl" | "br";
  size: number; // доля ширины кадра
  opacity: number;
};

export type RenderSettings = {
  mode: FrameMode;
  offset: number; // 0..1 — какую часть кадра оставить при обрезке по ширине
  cues: Cue[] | null; // время относительно начала клипа
  style: SubtitleStyle;
  fontFamily: string;
  logo: LogoOverlay | null;
};

export type AudioSettings = {
  videoVolume: number; // 0..1
  music: { buffer: AudioBuffer; volume: number } | null;
};

export function outputSize(mode: FrameMode, vw: number, vh: number) {
  if (mode !== "original") return { w: 1080, h: 1920 };
  const scale = Math.min(1, 1920 / Math.max(vw, vh));
  // Кодеки требуют чётные размеры.
  return { w: Math.round((vw * scale) / 2) * 2, h: Math.round((vh * scale) / 2) * 2 };
}

export function drawFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  s: RenderSettings,
  clipTime: number,
) {
  const { width: W, height: H } = ctx.canvas;
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return;

  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);

  if (s.mode === "original") {
    ctx.drawImage(video, 0, 0, W, H);
  } else if (s.mode === "crop") {
    const scale = Math.max(W / vw, H / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    ctx.drawImage(video, (W - dw) * s.offset, (H - dh) / 2, dw, dh);
  } else {
    // Размытый фон на весь экран + всё видео целиком по центру.
    const cover = Math.max(W / vw, H / vh);
    ctx.save();
    ctx.filter = `blur(${Math.round(W * 0.04)}px) brightness(0.55)`;
    ctx.drawImage(video, (W - vw * cover) / 2, (H - vh * cover) / 2, vw * cover, vh * cover);
    ctx.restore();
    const contain = Math.min(W / vw, H / vh);
    ctx.drawImage(video, (W - vw * contain) / 2, (H - vh * contain) / 2, vw * contain, vh * contain);
  }

  if (s.logo) drawLogo(ctx, s.logo, W, H);
  const cue = s.cues ? cueAt(s.cues, clipTime) : null;
  if (cue) drawSubtitle(ctx, cue.text, s.style, W, H, s.fontFamily);
}

function drawLogo(ctx: CanvasRenderingContext2D, logo: LogoOverlay, W: number, H: number) {
  const { naturalWidth: lw, naturalHeight: lh } = logo.image;
  if (!lw || !lh) return;
  const w = W * logo.size;
  const h = (w * lh) / lw;
  const m = W * 0.045;
  const x = logo.corner.endsWith("l") ? m : W - w - m;
  const y = logo.corner.startsWith("t") ? m : H - h - m;
  ctx.save();
  ctx.globalAlpha = logo.opacity;
  ctx.drawImage(logo.image, x, y, w, h);
  ctx.restore();
}

function pickMimeType() {
  const candidates = [
    "video/mp4;codecs=avc1.640028,mp4a.40.2",
    "video/mp4;codecs=avc1,mp4a.40.2",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm",
  ];
  return candidates.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

// Записывает отрезок [from, to] исходного видео в реальном времени.
export async function renderClip(
  sourceUrl: string,
  from: number,
  to: number,
  settings: RenderSettings,
  audio: AudioSettings,
  onProgress: (share: number) => void,
): Promise<{ blob: Blob; ext: "mp4" | "webm" }> {
  const video = document.createElement("video");
  video.src = sourceUrl;
  video.playsInline = true;
  video.preload = "auto";
  await once(video, "loadedmetadata");

  const { w, h } = outputSize(settings.mode, video.videoWidth, video.videoHeight);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  await document.fonts.load(`800 40px ${settings.fontFamily}`).catch(() => {});

  // Звук идёт в запись, но не в динамики: звук видео + музыка, каждый со своей громкостью.
  const audioCtx = new AudioContext();
  const audioOut = audioCtx.createMediaStreamDestination();
  const videoGain = audioCtx.createGain();
  videoGain.gain.value = audio.videoVolume;
  audioCtx.createMediaElementSource(video).connect(videoGain).connect(audioOut);

  let musicSource: AudioBufferSourceNode | null = null;
  if (audio.music) {
    musicSource = audioCtx.createBufferSource();
    musicSource.buffer = audio.music.buffer;
    musicSource.loop = true; // трек короче клипа — повторяем
    const musicGain = audioCtx.createGain();
    musicSource.connect(musicGain).connect(audioOut);
    // Плавное затухание в последние 1.5 секунды клипа.
    const length = to - from;
    const fade = Math.min(1.5, length / 3);
    const t0 = audioCtx.currentTime;
    musicGain.gain.setValueAtTime(audio.music.volume, t0);
    musicGain.gain.setValueAtTime(audio.music.volume, t0 + length - fade);
    musicGain.gain.linearRampToValueAtTime(0, t0 + length);
  }

  const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...audioOut.stream.getAudioTracks()]);
  const mimeType = pickMimeType();
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_500_000, audioBitsPerSecond: 160_000 });
  const parts: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && parts.push(e.data);
  const stopped = new Promise<void>((r) => (recorder.onstop = () => r()));

  video.currentTime = from;
  await once(video, "seeked");
  drawFrame(ctx, video, settings, 0);

  recorder.start(500);
  await audioCtx.resume();
  musicSource?.start();
  await video.play();

  await new Promise<void>((resolve) => {
    const tick = () => {
      const t = video.currentTime;
      drawFrame(ctx, video, settings, t - from);
      onProgress(Math.min(1, (t - from) / (to - from)));
      if (t >= to || video.ended) return resolve();
      video.requestVideoFrameCallback(tick);
    };
    video.requestVideoFrameCallback(tick);
  });

  video.pause();
  musicSource?.stop();
  recorder.stop();
  await stopped;
  stream.getTracks().forEach((t) => t.stop());
  await audioCtx.close();
  video.removeAttribute("src");
  video.load();

  return { blob: new Blob(parts, { type: mimeType.split(";")[0] || "video/webm" }), ext: mimeType.includes("mp4") ? "mp4" : "webm" };
}

// Кадр клипа как картинка-обложка (JPEG) — с теми же обрезкой, логотипом и субтитрами.
export async function renderCover(sourceUrl: string, time: number, clipStart: number, settings: RenderSettings): Promise<Blob> {
  const video = document.createElement("video");
  video.src = sourceUrl;
  video.muted = true;
  video.preload = "auto";
  await once(video, "loadedmetadata");
  video.currentTime = time;
  await once(video, "seeked");
  const { w, h } = outputSize(settings.mode, video.videoWidth, video.videoHeight);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  drawFrame(canvas.getContext("2d")!, video, settings, time - clipStart);
  video.removeAttribute("src");
  video.load();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Не удалось сделать обложку"))), "image/jpeg", 0.88),
  );
}

export async function decodeMusic(file: File): Promise<AudioBuffer> {
  const ctx = new AudioContext();
  try {
    return await ctx.decodeAudioData(await file.arrayBuffer());
  } finally {
    await ctx.close();
  }
}

// Звук отрезка для Whisper: моно, 16 кГц.
export async function extractAudio(file: File, from: number, to: number): Promise<Float32Array> {
  const ctx = new AudioContext({ sampleRate: 16000 });
  try {
    const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
    const data = decoded.getChannelData(0);
    return data.slice(Math.floor(from * 16000), Math.floor(to * 16000));
  } finally {
    await ctx.close();
  }
}

function once(el: HTMLElement, event: string) {
  return new Promise<void>((resolve, reject) => {
    el.addEventListener(event, () => resolve(), { once: true });
    el.addEventListener("error", () => reject(new Error("Не удалось прочитать видео")), { once: true });
  });
}
