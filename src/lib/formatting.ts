// Простая разметка постов и её перевод под каждую соцсеть.
//   **жирный**  *курсив*  ~~зачёркнутый~~  ||спойлер||  `код`  [текст](https://ссылка)
// Telegram: HTML (parse_mode=HTML). VK: форматирования нет — убираем разметку.

export const PLATFORMS = ["telegram", "vk", "instagram", "threads"] as const;
export type Platform = (typeof PLATFORMS)[number];
export type PostTexts = Partial<Record<Platform, string>>;

// *курсив* — в том числе внутри слова (так ставит кнопка «К»), но не вплотную к цифрам: 2*3*4 не трогаем.
const ITALIC = /(^|[^*\p{N}])\*([^*\s\p{N}](?:[^*\n]*?[^*\s\p{N}])?)\*(?![*\p{N}])/gu;
const LINK = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;
const BOLD = /\*\*([^*\n](?:[^\n]*?[^*\n])?)\*\*/g;

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function toTelegramHtml(text: string): string {
  // Код не форматируем внутри — прячем его заранее.
  const codes: string[] = [];
  let s = escapeHtml(text).replace(/`([^`\n]+)`/g, (_, code) => {
    codes.push(code);
    return `\u0000${codes.length - 1}\u0000`;
  });
  s = s
    .replace(LINK, (_, label, url) => `<a href="${url.replace(/"/g, "&quot;")}">${label}</a>`)
    .replace(BOLD, "<b>$1</b>")
    .replace(ITALIC, "$1<i>$2</i>")
    .replace(/~~([^~\n]+?)~~/g, "<s>$1</s>")
    .replace(/\|\|([^|\n]+?)\|\|/g, '<span class="tg-spoiler">$1</span>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[Number(i)]}</code>`);
}

export function toPlainText(text: string): string {
  let s = text.replace(LINK, (_, label, url) => (label === url ? url : `${label} (${url})`));
  // Код не трогаем — прячем его заранее.
  const codes: string[] = [];
  s = s.replace(/`([^`\n]+)`/g, (_, code) => {
    codes.push(code);
    return `\u0000${codes.length - 1}\u0000`;
  });
  // Вложенное оформление (**жир *и курсив***) снимаем слоями, пока что-то меняется.
  for (let i = 0; i < 5; i++) {
    const before = s;
    s = s
      .replace(BOLD, "$1")
      .replace(ITALIC, "$1$2")
      .replace(/~~([^~\n]+?)~~/g, "$1")
      .replace(/\|\|([^|\n]+?)\|\|/g, "$1");
    if (s === before) break;
  }
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[Number(i)]);
}

// Видимая длина в Telegram: лимиты считаются без разметки.
export function visibleLength(text: string) {
  return toPlainText(text.replace(LINK, "$1")).length;
}

export function textFor(platform: string, main: string, texts: PostTexts | null | undefined) {
  const own = texts?.[platform as Platform];
  return own && own.trim() ? own : main;
}

export function parseTexts(raw: unknown): PostTexts {
  try {
    const obj = JSON.parse(String(raw ?? "{}")) as Record<string, unknown>;
    const out: PostTexts = {};
    for (const p of PLATFORMS) if (typeof obj?.[p] === "string" && (obj[p] as string).trim()) out[p] = (obj[p] as string).trim();
    return out;
  } catch {
    return {};
  }
}
