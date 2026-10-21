import "server-only";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { MEDIA_BUCKET } from "@/lib/media";
import { saveAccountToken } from "@/lib/secrets";
import { createAdminClient } from "@/lib/supabase/admin";

// Instagram API with Instagram Login (graph.instagram.com).
// Публиковать можно только с фото/видео: Meta сама скачивает файлы по публичной ссылке.

const API = "https://graph.instagram.com/v26.0";
export const IG_CAPTION_LIMIT = 2200;
const REFRESH_AFTER_DAYS = 30; // токен живёт 60 дней — продлеваем заранее

export class IgError extends Error {
  constructor(public code: number, public subcode: number | undefined, message: string) {
    super(message);
  }
}

type IgErrorBody = { error?: { code: number; error_subcode?: number; message: string; error_user_msg?: string } };

async function ig<T>(path: string, token: string, params: Record<string, string | number | boolean | undefined> = {}, method: "GET" | "POST" = "GET"): Promise<T> {
  const query = new URLSearchParams({ access_token: token });
  for (const [k, v] of Object.entries(params)) if (v !== undefined) query.set(k, String(v));
  const url = method === "GET" ? `${API}${path}?${query}` : `${API}${path}`;
  const res = await fetch(url, {
    method,
    body: method === "POST" ? query : undefined,
    headers: method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : undefined,
    cache: "no-store",
  });
  const data = (await res.json()) as T & IgErrorBody;
  if (data.error) throw new IgError(data.error.code, data.error.error_subcode, data.error.error_user_msg || data.error.message);
  return data;
}

export type IgProfile = { user_id: string; username: string; account_type?: string };

export function getProfile(token: string) {
  return ig<IgProfile>("/me", token, { fields: "user_id,username,account_type" });
}

// Продлевает долгоживущий токен, если ему больше 30 дней. Возвращает актуальный токен.
export async function freshToken(accountId: string, token: string): Promise<string> {
  const { data } = await createAdminClient().from("account_secrets").select("updated_at").eq("account_id", accountId).maybeSingle();
  const age = data ? Date.now() - new Date(data.updated_at).getTime() : 0;
  if (age < REFRESH_AFTER_DAYS * 86_400_000) return token;
  try {
    const res = await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`, { cache: "no-store" });
    const body = (await res.json()) as { access_token?: string };
    if (body.access_token) {
      await saveAccountToken(accountId, body.access_token);
      return body.access_token;
    }
  } catch (err) {
    console.error("instagram token refresh failed", err);
  }
  return token;
}

// --- подготовка медиа ---

type Media = { kind: "photo" | "video"; blob: Blob; path: string; cover?: string; coverBlob?: Blob };

// Фото для Instagram: только JPEG, ширина до 1440, пропорции от 4:5 до 1.91:1 (лишнее обрезаем по центру).
async function toInstagramJpeg(blob: Blob): Promise<Buffer> {
  const input = Buffer.from(await blob.arrayBuffer());
  const img = sharp(input, { failOn: "none" }).rotate(); // учесть поворот из EXIF
  const meta = await img.metadata();
  let w = meta.autoOrient?.width ?? meta.width ?? 1080;
  let h = meta.autoOrient?.height ?? meta.height ?? 1080;
  const ratio = w / h;
  if (ratio < 4 / 5) h = Math.round(w / (4 / 5));
  else if (ratio > 1.91) w = Math.round(h * 1.91);
  return img
    .resize({ width: w, height: h, fit: "cover", position: "centre" })
    .resize({ width: Math.min(1440, Math.max(320, w)), withoutEnlargement: false })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer();
}

// Временный JPEG в хранилище + публичная ссылка для Meta. Возвращает ссылку и путь для удаления.
async function uploadTemp(buffer: Buffer) {
  const db = createAdminClient();
  const path = `ig-tmp/${randomUUID()}.jpg`;
  const { error } = await db.storage.from(MEDIA_BUCKET).upload(path, buffer, { contentType: "image/jpeg" });
  if (error) throw new IgError(0, undefined, "Не удалось подготовить фото для Instagram");
  return { url: await signed(path), path };
}

async function signed(path: string) {
  const { data, error } = await createAdminClient().storage.from(MEDIA_BUCKET).createSignedUrl(path, 2 * 60 * 60);
  if (error || !data) throw new IgError(0, undefined, "Не удалось выдать ссылку на файл для Instagram");
  return data.signedUrl;
}

async function waitReady(containerId: string, token: string, isVideo: boolean) {
  const deadline = Date.now() + (isVideo ? 5 * 60_000 : 60_000);
  for (;;) {
    const { status_code } = await ig<{ status_code: string }>(`/${containerId}`, token, { fields: "status_code" });
    if (status_code === "FINISHED") return;
    if (status_code === "ERROR" || status_code === "EXPIRED") {
      throw new IgError(0, undefined, "Instagram не смог обработать файл (проверьте формат и длительность видео: от 3 секунд).");
    }
    if (Date.now() > deadline) throw new IgError(0, undefined, "Instagram слишком долго обрабатывает видео. Попробуйте ещё раз позже.");
    await new Promise((r) => setTimeout(r, isVideo ? 5000 : 2000));
  }
}

// Публикует пост: одно фото, Reels или карусель. Возвращает id публикации.
export async function publishToInstagram(userId: string, token: string, caption: string, media: Media[]): Promise<string> {
  if (!media.length) throw new IgError(0, undefined, "Instagram публикует только посты с фото или видео.");
  if (caption.length > IG_CAPTION_LIMIT) throw new IgError(0, undefined, `Подпись для Instagram длиннее ${IG_CAPTION_LIMIT} символов.`);

  const temp: string[] = [];
  try {
    const items = media.slice(0, 20);
    const asCarousel = items.length > 1;
    const children: string[] = [];
    let single: { id: string; video: boolean } | null = null;

    for (const m of items) {
      const params: Record<string, string | boolean | undefined> = {};
      if (m.kind === "photo") {
        const t = await uploadTemp(await toInstagramJpeg(m.blob));
        temp.push(t.path);
        params.image_url = t.url;
      } else {
        params.media_type = asCarousel ? "VIDEO" : "REELS";
        params.video_url = await signed(m.path);
        if (!asCarousel) params.share_to_feed = true;
        if (m.coverBlob && !asCarousel) {
          const t = await uploadTemp(await toInstagramJpeg(m.coverBlob));
          temp.push(t.path);
          params.cover_url = t.url;
        }
      }
      if (asCarousel) params.is_carousel_item = true;
      else params.caption = caption || undefined;

      const { id } = await ig<{ id: string }>(`/${userId}/media`, token, params, "POST");
      if (asCarousel) children.push(id);
      else single = { id, video: m.kind === "video" };
    }

    let creationId: string;
    if (asCarousel) {
      // Видео внутри карусели тоже должны дообработаться.
      await Promise.all(children.map((id, i) => waitReady(id, token, items[i].kind === "video")));
      const { id } = await ig<{ id: string }>(
        `/${userId}/media`,
        token,
        { media_type: "CAROUSEL", children: children.join(","), caption: caption || undefined },
        "POST",
      );
      creationId = id;
      await waitReady(id, token, false);
    } else {
      creationId = single!.id;
      await waitReady(creationId, token, single!.video);
    }

    const { id } = await ig<{ id: string }>(`/${userId}/media_publish`, token, { creation_id: creationId }, "POST");
    return id;
  } finally {
    // Временные JPEG больше не нужны (Meta уже скачала их).
    if (temp.length) await createAdminClient().storage.from(MEDIA_BUCKET).remove(temp);
  }
}

export function explainInstagramError(err: unknown): string {
  if (err instanceof IgError) {
    if (err.code === 190) return "Токен Instagram недействителен или истёк. Сгенерируйте новый в кабинете Meta и подключите аккаунт заново.";
    if (err.code === 10 || err.code === 200) return "У токена Instagram нет права на публикацию (instagram_business_content_publish).";
    if (err.subcode === 2207042 || err.code === 9) return "Instagram: исчерпан дневной лимит публикаций. Попробуйте завтра.";
    if (err.subcode === 2207026 || err.subcode === 2207005) return "Instagram не принял формат файла.";
    if (err.subcode === 2207009) return "Instagram не принял пропорции фото.";
    if (err.subcode === 2207004) return "Фото больше 8 МБ — Instagram его не принимает.";
    if (err.subcode === 2207050) return "Аккаунт Instagram ограничен: зайдите в приложение Instagram и выполните требуемые действия.";
    if (err.subcode === 2207051) return "Instagram заблокировал действие как подозрительное. Обжалуйте в приложении Instagram.";
    return err.code ? `Instagram: ${err.message}` : err.message;
  }
  return "Не удалось связаться с Instagram.";
}

// Статистика публикации: просмотры, лайки, комментарии, репосты (+ сохранения как «пересылки»).
// null — пост удалён или недоступен.
export async function instagramPostStats(mediaId: string, token: string) {
  try {
    const res = await ig<{ data: { name: string; values: { value: number }[] }[] }>(`/${mediaId}/insights`, token, {
      metric: "views,likes,comments,shares,saved",
    });
    const v = (name: string) => res.data.find((m) => m.name === name)?.values[0]?.value ?? 0;
    return { views: v("views"), reactions: v("likes"), comments: v("comments"), forwards: v("shares") + v("saved") };
  } catch (err) {
    if (err instanceof IgError && err.code === 100) return null;
    throw err;
  }
}
