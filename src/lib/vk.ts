import "server-only";

// Обёртка над VK API для ключа сообщества.
// Ключ сообщества официально умеет публиковать текст и ссылки (wall.post с from_group=1).

const API = process.env.VK_API_URL ?? "https://api.vk.ru/method";
const VERSION = "5.199";

export class VkError extends Error {
  constructor(public code: number, message: string) {
    super(message);
  }
}

export async function vk<T = unknown>(method: string, token: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const body = new URLSearchParams({ v: VERSION });
  for (const [k, v] of Object.entries(params)) if (v !== undefined) body.set(k, String(v));
  const res = await fetch(`${API}/${method}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
  });
  const data = (await res.json()) as { response?: T; error?: { error_code: number; error_msg: string } };
  if (data.error) throw new VkError(data.error.error_code, data.error.error_msg);
  return data.response as T;
}

export type VkGroup = { id: number; name: string; screen_name?: string };

// Ключ сообщества: groups.getById без group_id возвращает «свою» группу.
export async function groupForToken(token: string): Promise<VkGroup> {
  const res = await vk<{ groups?: VkGroup[] } | VkGroup[]>("groups.getById", token);
  const groups = Array.isArray(res) ? res : res.groups ?? [];
  if (!groups[0]) throw new VkError(0, "Группа не найдена");
  return groups[0];
}

export function explainVkError(err: unknown): string {
  if (err instanceof VkError) {
    if (err.code === 5) return "Ключ VK недействителен или удалён. Создайте новый ключ в настройках группы и подключите заново.";
    if (err.code === 15 || err.code === 27) return "У ключа VK нет нужных прав. Создайте ключ с правами «стена», «фотографии» и «управление».";
    if (err.code === 6 || err.code === 9) return "VK просит подождать: слишком много запросов. Попробуйте позже.";
    if (err.code === 214) return "Публикация на стене группы запрещена её настройками.";
    if (err.code === 219) return "VK отклонил ссылку в посте.";
    return `VK: ${err.message}`;
  }
  return "Не удалось связаться с VK.";
}

// Фото для поста через загрузку «для сообщений»: обычная загрузка на стену
// ключу сообщества запрещена (ошибка 27). Возвращает строку вложения photo<owner>_<id>.
export async function uploadPhotoForWall(token: string, blob: Blob, filename: string): Promise<string> {
  const server = await vk<{ upload_url: string }>("photos.getMessagesUploadServer", token);
  const form = new FormData();
  form.append("photo", blob, filename);
  const uploaded = (await (await fetch(server.upload_url, { method: "POST", body: form })).json()) as {
    server: number;
    photo: string;
    hash: string;
  };
  if (!uploaded.photo || uploaded.photo === "[]") throw new VkError(0, "VK не принял файл фото");
  const [saved] = await vk<{ id: number; owner_id: number; access_key?: string }[]>("photos.saveMessagesPhoto", token, {
    server: uploaded.server,
    photo: uploaded.photo,
    hash: uploaded.hash,
  });
  return `photo${saved.owner_id}_${saved.id}${saved.access_key ? `_${saved.access_key}` : ""}`;
}
