// Субтитры: разбиение распознанного текста на короткие строки и стили отрисовки.

export type Cue = { id: string; start: number; end: number; text: string };

export type SubtitleStyle = {
  id: string;
  label: string;
  color: string;
  stroke: string | null;
  box: string | null; // фон-плашка под текстом
  position: "bottom" | "center";
  uppercase: boolean;
};

export const SUBTITLE_STYLES: SubtitleStyle[] = [
  { id: "classic", label: "Классика", color: "#ffffff", stroke: "#000000", box: null, position: "bottom", uppercase: false },
  { id: "accent", label: "Жёлтый акцент", color: "#ffe14d", stroke: "#000000", box: null, position: "center", uppercase: true },
  { id: "plate", label: "Плашка", color: "#ffffff", stroke: null, box: "rgba(0,0,0,0.72)", position: "bottom", uppercase: false },
];

const MAX_WORDS = 4; // на экране одновременно — не больше 4 слов, как в Reels/Shorts

type RawChunk = { text: string; timestamp: [number, number | null] };

// Whisper отдаёт фразы по несколько секунд. Делим их на короткие строки,
// распределяя время пропорционально длине слов. Время — относительно начала клипа.
export function chunksToCues(chunks: RawChunk[], clipDuration: number): Cue[] {
  const cues: Cue[] = [];
  chunks.forEach((chunk, i) => {
    const words = chunk.text.trim().split(/\s+/).filter(Boolean);
    if (!words.length) return;
    const start = chunk.timestamp[0] ?? 0;
    const end = chunk.timestamp[1] ?? chunks[i + 1]?.timestamp[0] ?? clipDuration;
    const totalChars = words.reduce((n, w) => n + w.length, 0) || 1;

    let t = start;
    for (let w = 0; w < words.length; w += MAX_WORDS) {
      const group = words.slice(w, w + MAX_WORDS);
      const share = group.reduce((n, x) => n + x.length, 0) / totalChars;
      const groupEnd = Math.min(end, t + (end - start) * share);
      cues.push({ id: crypto.randomUUID(), start: t, end: groupEnd, text: group.join(" ") });
      t = groupEnd;
    }
  });
  return cues;
}

export function cueAt(cues: Cue[], time: number) {
  return cues.find((c) => time >= c.start && time < c.end) ?? null;
}

// Рисует строку субтитров на кадре 1080×1920 (или другом размере).
export function drawSubtitle(
  ctx: CanvasRenderingContext2D,
  text: string,
  style: SubtitleStyle,
  w: number,
  h: number,
  fontFamily: string,
) {
  const fontSize = Math.round(w * 0.068);
  const content = style.uppercase ? text.toUpperCase() : text;
  ctx.save();
  ctx.font = `800 ${fontSize}px ${fontFamily}, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";

  const lines = wrap(ctx, content, w * 0.84);
  const lineHeight = fontSize * 1.22;
  const blockHeight = lines.length * lineHeight;
  const centerY = style.position === "center" ? h * 0.5 : h * 0.76;
  let y = centerY - blockHeight / 2 + lineHeight / 2;

  for (const line of lines) {
    if (style.box) {
      const width = ctx.measureText(line).width + fontSize * 0.7;
      ctx.fillStyle = style.box;
      roundRect(ctx, w / 2 - width / 2, y - lineHeight / 2, width, lineHeight, fontSize * 0.25);
    }
    if (style.stroke) {
      ctx.strokeStyle = style.stroke;
      ctx.lineWidth = fontSize * 0.16;
      ctx.strokeText(line, w / 2, y);
    }
    ctx.fillStyle = style.color;
    ctx.fillText(line, w / 2, y);
    y += lineHeight;
  }
  ctx.restore();
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}
