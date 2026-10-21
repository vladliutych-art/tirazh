import "server-only";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { MEDIA_BUCKET } from "@/lib/media";
import { saveAccountToken } from "@/lib/secrets";
import { createAdminClient } from "@/lib/supabase/admin";

// Threads API (graph.threads.net). В отличие от Instagram, можно публиковать и просто текст.
// Файлы Meta скачивает сама по публичной ссылке.

const API = "https://graph.threads.net/v1.0";
export const THREADS_TEXT_LIMIT = 500;
const REFRESH_AFTER_DAYS = 30;

export class ThreadsError extends Error {
  constructor(public code: number, public subcode: number | undefined, message: string) {
    super(message);
  }
}

type ErrBody = { error?: { code: number; error_subcode?: number; message: string; error_user_msg?: string } };

async function th<T>(path: string, token: string, params: Record<string, string | number | boolean | undefined> = {}, method: "GET" | "POST" = "GET"): Promise<T> {
  const query = new URLSearchParams({ access_token: token });
  for (const [k, v] of Object.entries(params)) if (v !== undefined) query.set(k, String(v));
  const res = await fetch(method === "GET" ? `${API}${path}?${query}` : `${API}${path}`, {
    method,
    body: method === "POST" ? query : undefined,
    headers: method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : undefined,
    cache: "no-store",
  });
  const data = (await res.json()) as T & ErrBody;
  if (data.error) throw new ThreadsError(data.error.code, data.error.error_subcode, data.error.error_user_msg || data.error.message);
  return data;
}

export function getThreadsProfile(token: string) {
  return th<{ id: string; username: string }>("/me", token, { fields: "id,username" });
}

export async function freshThreadsToken(accountId: string, token: string): Promise<string> {
  const { data } = await createAdminClient().from("account_secrets").select("updated_at").eq("account_id", accountId).maybeSingle();
  const age = data ? Date.now() - new Date(data.updated_at).getTime() : 0;
  if (age < REFRESH_AFTER_DAYS * 86_400_000) return token;
  try {
    const res = await fetch(`https://graph.threads.net/refresh_access_token?grant_type=th_refresh_token&access_token=${encodeURIComponent(token)}`, { cache: "no-store" });
    const body = (await res.json()) as { access_token?: string };
    if (body.access_token) {
      await saveAccountToken(accountId, body.access_token);
      return body.access_token;
    }
  } catch (err) {
    console.error("threads token refresh failed", err);
  }
  return token;
}

type Media = { kind: "photo" | "video"; blob: Blob; path: string };

// Фото для Threads: JPEG, ширина 320–1440 (пропорции свободнее, чем в Instagram).
async function toJpeg(blob: Blob) {
  return sharp(Buffer.from(await blob.arrayBuffer()), { failOn: "none" })
    .rotate()
    .resize({ width: 1440, withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer();
}

async function signed(path: string) {
  const { data, error } = await createAdminClient().storage.from(MEDIA_BUCKET).createSignedUrl(path, 2 * 60 * 60);
  if (error || !data) throw new ThreadsError(0, undefined, "Не удалось выдать ссылку на файл для Threads");
  return data.signedUrl;
}

async function waitReady(id: string, token: string, isVideo: boolean) {
  const deadline = Date.now() + (isVideo ? 5 * 60_000 : 60_000);
  for (;;) {
    const { status, error_message } = await th<{ status: string; error_message?: string }>(`/${id}`, token, { fields: "status,error_message" });
    if (status === "FINISHED") return;
    if (status === "ERROR" || status === "EXPIRED") throw new ThreadsError(0, undefined, `Threads не смог обработать файл${error_message ? `: ${error_message}` : ""}.`);
    if (Date.now() > deadline) throw new ThreadsError(0, undefined, "Threads слишком долго обрабатывает файл. Попробуйте позже.");
    await new Promise((r) => setTimeout(r, isVideo ? 5000 : 1500));
  }
}

export async function publishToThreads(userId: string, token: string, text: string, media: Media[]): Promise<string> {
  if (!text && !media.length) throw new ThreadsError(0, undefined, "Пустой пост: нет ни текста, ни файлов.");
  if (text.length > THREADS_TEXT_LIMIT) throw new ThreadsError(0, undefined, `Текст для Threads длиннее ${THREADS_TEXT_LIMIT} символов — сократите его или задайте свой текст для Threads.`);

  const temp: string[] = [];
  const db = createAdminClient();
  try {
    const items = media.slice(0, 20);
    const carousel = items.length > 1;

    const mediaParams = async (m: Media) => {
      if (m.kind === "video") return { media_type: "VIDEO", video_url: await signed(m.path) };
      const path = `ig-tmp/${randomUUID()}.jpg`;
      await db.storage.from(MEDIA_BUCKET).upload(path, await toJpeg(m.blob), { contentType: "image/jpeg" });
      temp.push(path);
      return { media_type: "IMAGE", image_url: await signed(path) };
    };

    let creationId: string;
    if (!items.length) {
      ({ id: creationId } = await th<{ id: string }>(`/${userId}/threads`, token, { media_type: "TEXT", text }, "POST"));
    } else if (!carousel) {
      ({ id: creationId } = await th<{ id: string }>(`/${userId}/threads`, token, { ...(await mediaParams(items[0])), text: text || undefined }, "POST"));
      await waitReady(creationId, token, items[0].kind === "video");
    } else {
      const children: string[] = [];
      for (const m of items) {
        const { id } = await th<{ id: string }>(`/${userId}/threads`, token, { ...(await mediaParams(m)), is_carousel_item: true }, "POST");
        children.push(id);
      }
      await Promise.all(children.map((id, i) => waitReady(id, token, items[i].kind === "video")));
      ({ id: creationId } = await th<{ id: string }>(
        `/${userId}/threads`,
        token,
        { media_type: "CAROUSEL", children: children.join(","), text: text || undefined },
        "POST",
      ));
      await waitReady(creationId, token, false);
    }

    const { id } = await th<{ id: string }>(`/${userId}/threads_publish`, token, { creation_id: creationId }, "POST");
    return id;
  } finally {
    if (temp.length) await db.storage.from(MEDIA_BUCKET).remove(temp);
  }
}

export function explainThreadsError(err: unknown): string {
  if (err instanceof ThreadsError) {
    if (err.code === 190) return "Токен Threads недействителен или истёк. Сгенерируйте новый в кабинете Meta и подключите профиль заново.";
    if (err.code === 10 || err.code === 200) return "У токена Threads нет права на публикацию (threads_content_publish).";
    if (err.code === 4 || err.code === 9) return "Threads: исчерпан лимит публикаций. Попробуйте позже.";
    return err.code ? `Threads: ${err.message}` : err.message;
  }
  return "Не удалось связаться с Threads.";
}

// Статистика публикации Threads. null — пост удалён или недоступен.
export async function threadsPostStats(threadId: string, token: string) {
  try {
    const res = await th<{ data: { name: string; values: { value: number }[] }[] }>(`/${threadId}/insights`, token, {
      metric: "views,likes,replies,reposts,quotes,shares",
    });
    const v = (name: string) => res.data.find((m) => m.name === name)?.values[0]?.value ?? 0;
    return { views: v("views"), reactions: v("likes"), comments: v("replies"), forwards: v("reposts") + v("quotes") + v("shares") };
  } catch (err) {
    if (err instanceof ThreadsError && err.code === 100) return null;
    throw err;
  }
}
