// Общие правила для медиа: используются и в браузере, и на сервере.

export type MediaItem = {
  path: string; // путь в бакете media: <user_id>/<uuid>.<ext>
  kind: "photo" | "video";
  mime: string;
  size: number;
  width?: number;
  height?: number;
  duration?: number;
  cover?: string; // обложка видео: путь к картинке в том же бакете
};

export const MEDIA_BUCKET = "media";
export const MAX_MEDIA = 10; // лимит альбома в Telegram
export const MAX_FILE_BYTES = 50 * 1024 * 1024; // лимит Supabase Free и Telegram Bot API
export const CAPTION_LIMIT = 1024; // подпись к медиа в Telegram
export const TEXT_LIMIT = 4096; // обычное сообщение в Telegram

export const ACCEPTED_MIME = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/quicktime",
  "video/webm",
];

export function mediaKind(mime: string): MediaItem["kind"] | null {
  if (!ACCEPTED_MIME.includes(mime)) return null;
  return mime.startsWith("video/") ? "video" : "photo";
}

// Проверка списка медиа, пришедшего из формы: только свои файлы и допустимые типы.
// allowed — пути, которые уже были в посте (их мог загрузить другой участник проекта).
export function parseMedia(raw: unknown, userId: string, allowed: Set<string> = new Set()): MediaItem[] | string {
  const ok = (p: string) => (p.startsWith(`${userId}/`) || allowed.has(p)) && !p.includes("..");
  if (raw == null || raw === "") return [];
  let items: unknown;
  try {
    items = JSON.parse(String(raw));
  } catch {
    return "Не удалось прочитать список файлов.";
  }
  if (!Array.isArray(items)) return "Не удалось прочитать список файлов.";
  if (items.length > MAX_MEDIA) return `Не больше ${MAX_MEDIA} файлов в одном посте.`;

  const result: MediaItem[] = [];
  for (const it of items as Partial<MediaItem>[]) {
    if (typeof it?.path !== "string" || !ok(it.path)) {
      return "Файл не найден. Загрузите его заново.";
    }
    const kind = typeof it.mime === "string" ? mediaKind(it.mime) : null;
    if (!kind) return "Неподдерживаемый тип файла.";
    const cover = typeof it.cover === "string" && ok(it.cover) ? it.cover : undefined;
    result.push({
      cover: kind === "video" ? cover : undefined,
      path: it.path,
      kind,
      mime: it.mime!,
      size: Number(it.size) || 0,
      width: num(it.width),
      height: num(it.height),
      duration: num(it.duration),
    });
  }
  return result;
}

function num(v: unknown) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
}
