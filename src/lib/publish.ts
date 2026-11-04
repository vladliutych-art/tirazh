import "server-only";
import { randomUUID } from "node:crypto";
import { textFor, toPlainText, toTelegramHtml, visibleLength, type PostTexts } from "@/lib/formatting";
import { CAPTION_LIMIT, MEDIA_BUCKET, type MediaItem } from "@/lib/media";
import { createAdminClient } from "@/lib/supabase/admin";
import { toMp4 } from "@/lib/video";
import { explainInstagramError, freshToken, publishToInstagram } from "@/lib/instagram";
import { getAccountToken } from "@/lib/secrets";
import { explainThreadsError, freshThreadsToken, publishToThreads } from "@/lib/threads";
import { explainTelegramError, tg, tgUpload } from "@/lib/telegram";
import { explainVkError, vk, VkError } from "@/lib/vk";

type Target = {
  id: string;
  status: string;
  account_id: string;
  // У неудачной цели Telegram здесь id уже отправленных фото/видео (не дошёл только текст).
  external_post_id: string | null;
  account: { platform: string; external_id: string; is_active: boolean; inactive_reason: string | null } | null;
};

type LoadedMedia = MediaItem & { blob: Blob; filename: string; coverBlob?: Blob };

// Публикует пост во все его соцсети и записывает результат по каждой.
// Повторный вызов отправляет только то, что ещё не опубликовано.
export async function publishPost(postId: string) {
  const db = createAdminClient();

  const { data: post } = await db.from("posts").select("id, text, texts, media").eq("id", postId).single();
  if (!post) throw new Error("Пост не найден");

  await db.from("posts").update({ status: "publishing", publish_started_at: new Date().toISOString() }).eq("id", postId);

  const { data: targets } = await db
    .from("post_targets")
    .select("id, status, account_id, external_post_id, account:social_accounts(platform, external_id, is_active, inactive_reason)")
    .eq("post_id", postId)
    .returns<Target[]>();

  const pending = (targets ?? []).filter((t) => t.status !== "published");
  // Файлы скачиваем один раз и отправляем во все соцсети.
  const temp: string[] = [];
  try {
    const media = pending.length ? await loadMedia((post.media ?? []) as MediaItem[], temp) : [];
    for (const target of pending) {
      const result =
        typeof media === "string" ? failed(media) : await publishTo(target, post.text, post.texts as PostTexts, media);
      await db.from("post_targets").update(result).eq("id", target.id);
    }
  } finally {
    // Перекодированные копии видео нужны были только на время публикации.
    if (temp.length) await db.storage.from(MEDIA_BUCKET).remove(temp);
  }

  const { data: after } = await db.from("post_targets").select("status").eq("post_id", postId);
  const statuses = (after ?? []).map((t) => t.status);
  const ok = statuses.filter((s) => s === "published").length;
  // Без единой соцсети (их отключили после планирования) пост никуда не ушёл — это ошибка, а не «опубликовано».
  const status = statuses.length && ok === statuses.length ? "published" : ok === 0 ? "failed" : "partial";
  await db.from("posts").update({ status }).eq("id", postId);
  return status;
}

// Итоговый статус поста по его целям — для рассылки, которая чинит прерванные публикации.
export async function settlePostStatus(postId: string) {
  const db = createAdminClient();
  const { data } = await db.from("post_targets").select("status").eq("post_id", postId);
  const statuses = (data ?? []).map((t) => t.status);
  const ok = statuses.filter((s) => s === "published").length;
  const status = statuses.length && ok === statuses.length ? "published" : ok === 0 ? "failed" : "partial";
  await db.from("posts").update({ status }).eq("id", postId);
}

// temp — сюда складываются пути временных файлов, которые нужно удалить после публикации.
async function loadMedia(items: MediaItem[], temp: string[]): Promise<LoadedMedia[] | string> {
  const db = createAdminClient();
  const loaded: LoadedMedia[] = [];
  for (const item of items) {
    const { data, error } = await db.storage.from(MEDIA_BUCKET).download(item.path);
    if (error || !data) return "Файл поста не найден в хранилище. Загрузите его заново.";
    // Обложка необязательна: если не скачалась, видео уйдёт без неё.
    const coverBlob = item.cover ? (await db.storage.from(MEDIA_BUCKET).download(item.cover)).data ?? undefined : undefined;
    const file: LoadedMedia = { ...item, blob: data, coverBlob, filename: item.path.split("/").pop() ?? "file" };
    loaded.push(item.mime === "video/webm" ? ((await webmToMp4(file, temp)) ?? file) : file);
  }
  return loaded;
}

// webm не принимает Instagram и плохо показывает Telegram — перекодируем в MP4.
// Копию кладём во временную папку хранилища: Instagram и Threads скачивают видео по ссылке.
async function webmToMp4(file: LoadedMedia, temp: string[]): Promise<LoadedMedia | null> {
  let blob: Blob;
  try {
    blob = await toMp4(file.blob);
  } catch (err) {
    console.error("webm → mp4 failed", file.path, err);
    return null; // отправим как есть: Telegram может принять, Instagram объяснит ошибку
  }
  const path = `ig-tmp/${randomUUID()}.mp4`;
  const { error } = await createAdminClient().storage.from(MEDIA_BUCKET).upload(path, blob, { contentType: "video/mp4" });
  if (error) return null;
  temp.push(path);
  return { ...file, path, mime: "video/mp4", size: blob.size, blob, filename: file.filename.replace(/\.webm$/i, ".mp4") };
}

async function publishTo(target: Target, mainText: string, texts: PostTexts, media: LoadedMedia[]) {
  const account = target.account;
  if (!account) return failed("Аккаунт удалён.");
  if (!account.is_active) {
    return failed(
      account.inactive_reason === "token"
        ? "Доступ к аккаунту истёк — подключите его заново на странице «Аккаунты»."
        : "Аккаунт отключён: проверьте права бота или переподключите его.",
    );
  }

  // Свой текст для этой соцсети, если задан, иначе основной.
  const text = textFor(account.platform, mainText, texts);

  if (account.platform === "telegram") {
    try {
      // Повтор после того, как медиа уже ушли, а текст нет: досылаем только текст.
      const sentMediaId = target.status === "failed" && target.external_post_id ? Number(target.external_post_id) : null;
      const messageId = await publishToTelegram(account.external_id, text, media, sentMediaId);
      return {
        status: "published",
        error: null,
        external_post_id: String(messageId),
        published_at: new Date().toISOString(),
      };
    } catch (err) {
      if (err instanceof TextNotSent) {
        return {
          status: "failed",
          error: `Фото и видео уже в канале, а текст не отправился: ${explainTelegramError(err.cause)} «Повторить» дошлёт только текст.`,
          external_post_id: String(err.mediaId),
        };
      }
      return failed(explainTelegramError(err));
    }
  }

  if (account.platform === "vk") {
    try {
      const token = await getAccountToken(target.account_id);
      if (!token) return failed("Ключ VK не найден. Подключите группу заново.");
      // В VK форматирования нет — отправляем чистый текст.
      const { postId, note } = await publishToVk(token, Number(account.external_id), toPlainText(text), media);
      return {
        status: "published",
        error: note,
        external_post_id: String(postId),
        published_at: new Date().toISOString(),
      };
    } catch (err) {
      return failed(explainVkError(err));
    }
  }

  if (account.platform === "instagram") {
    try {
      const saved = await getAccountToken(target.account_id);
      if (!saved) return failed("Токен Instagram не найден. Подключите аккаунт заново.");
      const token = await freshToken(target.account_id, saved);
      // В Instagram форматирования нет — отправляем чистый текст.
      const mediaId = await publishToInstagram(account.external_id, token, toPlainText(text), media);
      return { status: "published", error: null, external_post_id: mediaId, published_at: new Date().toISOString() };
    } catch (err) {
      return failed(explainInstagramError(err));
    }
  }

  if (account.platform === "threads") {
    try {
      const saved = await getAccountToken(target.account_id);
      if (!saved) return failed("Токен Threads не найден. Подключите профиль заново.");
      const token = await freshThreadsToken(target.account_id, saved);
      const id = await publishToThreads(account.external_id, token, toPlainText(text), media);
      return { status: "published", error: null, external_post_id: id, published_at: new Date().toISOString() };
    } catch (err) {
      return failed(explainThreadsError(err));
    }
  }

  return failed(`Публикация в ${account.platform} пока не поддерживается.`);
}

// VK по ключу сообщества: только текст и ссылки. Фото и видео VK молча выбрасывает
// из поста (загрузка на стену разрешена лишь приложениям с расширенными правами).
async function publishToVk(token: string, groupId: number, text: string, media: LoadedMedia[]) {
  if (!text) throw new VkError(0, "в VK можно опубликовать только текст, а в этом посте его нет.");
  const res = await vk<{ post_id: number }>("wall.post", token, { owner_id: -groupId, from_group: 1, message: text });
  const note = media.length ? "VK по ключу сообщества принимает только текст — фото и видео не отправлены." : null;
  return { postId: res.post_id, note };
}


// Медиа ушли, а длинный текст следом — нет. Запоминаем id медиа, чтобы при повторе не слать их снова.
class TextNotSent extends Error {
  constructor(public mediaId: number, public cause: unknown) {
    super("text not sent");
  }
}

// Текст без медиа — обычное сообщение. Одно медиа — фото/видео с подписью (GIF — анимацией).
// Несколько — альбом. Если текст длиннее подписи, он уходит следом отдельно.
async function publishToTelegram(chatId: string, text: string, media: LoadedMedia[], sentMediaId: number | null): Promise<number> {
  const html = toTelegramHtml(text);
  if (sentMediaId) {
    await tg("sendMessage", { chat_id: chatId, text: html, parse_mode: "HTML" });
    return sentMediaId;
  }
  if (!media.length) {
    const msg = await tg<{ message_id: number }>("sendMessage", { chat_id: chatId, text: html, parse_mode: "HTML" });
    return msg.message_id;
  }

  const captionFits = visibleLength(text) <= CAPTION_LIMIT;
  const caption = captionFits && text ? html : undefined;
  let firstId: number;

  if (media.length === 1) {
    const m = media[0];
    const field = m.kind === "video" ? "video" : m.mime === "image/gif" ? "animation" : "photo";
    const method = { video: "sendVideo", animation: "sendAnimation", photo: "sendPhoto" }[field];
    const msg = await tgUpload<{ message_id: number }>(
      method,
      {
        chat_id: chatId,
        caption,
        parse_mode: caption ? "HTML" : undefined,
        [field]: "attach://file0",
        ...videoParams(m, 0),
      },
      [{ name: "file0", blob: m.blob, filename: m.filename }, ...coverFiles([m])],
    );
    firstId = msg.message_id;
  } else {
    const group = media.map((m, i) => ({
      type: m.kind,
      media: `attach://file${i}`,
      ...(i === 0 && caption ? { caption, parse_mode: "HTML" } : {}),
      ...videoParams(m, i),
    }));
    const msgs = await tgUpload<{ message_id: number }[]>(
      "sendMediaGroup",
      { chat_id: chatId, media: group },
      [...media.map((m, i) => ({ name: `file${i}`, blob: m.blob, filename: m.filename })), ...coverFiles(media)],
    );
    firstId = msgs[0].message_id;
  }

  if (!captionFits) {
    try {
      await tg("sendMessage", { chat_id: chatId, text: html, parse_mode: "HTML" });
    } catch (err) {
      throw new TextNotSent(firstId, err);
    }
  }
  return firstId;
}

function videoParams(m: LoadedMedia, i: number) {
  if (m.kind !== "video") return {};
  return {
    width: m.width,
    height: m.height,
    duration: m.duration,
    supports_streaming: true,
    ...(m.coverBlob ? { cover: `attach://cover${i}` } : {}),
  };
}

function coverFiles(media: LoadedMedia[]) {
  return media.flatMap((m, i) => (m.coverBlob ? [{ name: `cover${i}`, blob: m.coverBlob, filename: `cover${i}.jpg` }] : []));
}

function failed(error: string) {
  return { status: "failed", error };
}
