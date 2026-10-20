import "server-only";

// Минимальная обёртка над Telegram Bot API.

type TgResponse<T> = { ok: true; result: T } | { ok: false; description: string; error_code: number };

export class TelegramError extends Error {
  constructor(public code: number, description: string) {
    super(description);
  }
}

export async function tg<T = unknown>(method: string, params: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    cache: "no-store",
  });
  const data = (await res.json()) as TgResponse<T>;
  if (!data.ok) throw new TelegramError(data.error_code, data.description);
  return data.result;
}

// Отправка с файлами (multipart). Файлы подставляются в поля через attach://<name>.
export async function tgUpload<T = unknown>(
  method: string,
  params: Record<string, unknown>,
  files: { name: string; blob: Blob; filename: string }[],
): Promise<T> {
  const form = new FormData();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    form.append(key, typeof value === "string" ? value : JSON.stringify(value));
  }
  for (const f of files) form.append(f.name, f.blob, f.filename);

  const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    body: form,
    cache: "no-store",
  });
  const data = (await res.json()) as TgResponse<T>;
  if (!data.ok) throw new TelegramError(data.error_code, data.description);
  return data.result;
}

export type TgChat ={ id: number; type: string; title?: string; username?: string };
export type TgUser = { id: number; username?: string; first_name?: string };
export type TgChatMember = {
  status: "creator" | "administrator" | "member" | "restricted" | "left" | "kicked";
  user: TgUser;
  can_post_messages?: boolean;
};

export function botUsername() {
  return process.env.TELEGRAM_BOT_USERNAME!;
}

// Бот может публиковать в чате: в канале нужен админ с правом постинга.
export function botCanPost(chat: TgChat, member: TgChatMember) {
  if (chat.type === "channel") {
    return member.status === "administrator" && member.can_post_messages !== false;
  }
  return member.status === "administrator" || member.status === "member";
}

// Понятные человеку причины ошибок публикации.
export function explainTelegramError(err: unknown): string {
  if (err instanceof TelegramError) {
    if (err.code === 403) return "Бот удалён из канала или лишён прав. Добавьте его снова администратором.";
    if (err.code === 400 && /chat not found/i.test(err.message)) return "Канал не найден. Возможно, он удалён.";
    if (err.code === 400 && /not enough rights/i.test(err.message)) return "У бота нет права публиковать сообщения.";
    if (err.code === 400 && /too long/i.test(err.message)) return "Текст слишком длинный для Telegram (максимум 4096 символов).";
    if (err.code === 413 || /too big|too large/i.test(err.message)) return "Файл слишком большой для Telegram (максимум 50 МБ).";
    if (/wrong file|failed to get http url|IMAGE_PROCESS_FAILED|PHOTO_INVALID/i.test(err.message)) return "Telegram не смог обработать файл. Попробуйте другой формат.";
    if (/can't parse entities/i.test(err.message)) return "Telegram не понял форматирование: проверьте, что все ** и [ссылки](…) закрыты.";
    if (err.code === 429) return "Telegram просит подождать: слишком много запросов. Попробуйте позже.";
    return `Telegram: ${err.message}`;
  }
  return "Не удалось связаться с Telegram.";
}
