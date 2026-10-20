import "server-only";
import { textFor, toPlainText, toTelegramHtml, visibleLength, type PostTexts } from "@/lib/formatting";
import { CAPTION_LIMIT, MEDIA_BUCKET, type MediaItem } from "@/lib/media";
import { createAdminClient } from "@/lib/supabase/admin";
import { explainInstagramError, freshToken, publishToInstagram } from "@/lib/instagram";
import { getAccountToken } from "@/lib/secrets";
import { explainThreadsError, freshThreadsToken, publishToThreads } from "@/lib/threads";
import { explainTelegramError, tg, tgUpload } from "@/lib/telegram";
import { explainVkError, vk, VkError } from "@/lib/vk";

type Target = {
  id: string;
  status: string;
  account_id: string;
  account: { platform: string; external_id: string; is_active: boolean } | null;
};

type LoadedMedia = MediaItem & { blob: Blob; filename: string; coverBlob?: Blob };

// Публикует пост во все его соцсети и записывает результат по каждой.
// Повторный вызов отправляет только то, что ещё не опубликовано.
export async function publishPost(postId: string) {
  const db = createAdminClient();

  const { data: post } = await db.from("posts").select("id, text, texts, media").eq("id", postId).single();
  if (!post) throw new Error("Пост не найден");

  await db.from("posts").update({ status: "publishing" }).eq("id", postId);

  const { data: targets } = await db
    .from("post_targets")
    .select("id, status, account_id, account:social_accounts(platform, external_id, is_active)")
    .eq("post_id", postId)
    .returns<Target[]>();

  const pending = (targets ?? []).filter((t) => t.status !== "published");
  // Файлы скачиваем один раз и отправляем во все соцсети.
  const media = pending.length ? await loadMedia((post.media ?? []) as MediaItem[]) : [];

  for (const target of pending) {
    const result =
      typeof media === "string" ? failed(media) : await publishTo(target, post.text, post.texts as PostTexts, media);
    await db.from("post_targets").update(result).eq("id", target.id);
  }

  const { data: after } = await db.from("post_targets").select("status").eq("post_id", postId);
  const statuses = (after ?? []).map((t) => t.status);
  const ok = statuses.filter((s) => s === "published").length;
  const status = ok === statuses.length ? "published" : ok === 0 ? "failed" : "partial";
  await db.from("posts").update({ status }).eq("id", postId);
  return status;
}

async function loadMedia(items: MediaItem[]): Promise<LoadedMedia[] | string> {
  const db = createAdminClient();
  const loaded: LoadedMedia[] = [];
  for (const item of items) {
    const { data, error } = await db.storage.from(MEDIA_BUCKET).download(item.path);
    if (error || !data) return "Файл поста не найден в хранилище. Загрузите его заново.";
    // Обложка необязательна: если не скачалась, видео уйдёт без неё.
    const coverBlob = item.cover ? (await db.storage.from(MEDIA_BUCKET).download(item.cover)).data ?? undefined : undefined;
    loaded.push({ ...item, blob: data, coverBlob, filename: item.path.split("/").pop() ?? "file" });
  }
  return loaded;
}

async function publishTo(target: Target, mainText: string, texts: PostTexts, media: LoadedMedia[]) {
  const account = target.account;
  if (!account) return failed("Аккаунт удалён.");
  if (!account.is_active) return failed("Аккаунт отключён: проверьте права бота или переподключите его.");

  // Свой текст для этой соцсети, если задан, иначе основной.
  const text = textFor(account.platform, mainText, texts);

  if (account.platform === "telegram") {
    try {
      const messageId = await publishToTelegram(account.external_id, text, media);
      return {
        status: "published",
        error: null,
        external_post_id: String(messageId),
        published_at: new Date().toISOString(),
      };
    } catch (err) {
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


// Текст без медиа — обычное сообщение. Одно медиа — фото/видео с подписью.
// Несколько — альбом. Если текст длиннее подписи, он уходит следом отдельно.
async function publishToTelegram(chatId: string, text: string, media: LoadedMedia[]): Promise<number> {
  const html = toTelegramHtml(text);
  if (!media.length) {
    const msg = await tg<{ message_id: number }>("sendMessage", { chat_id: chatId, text: html, parse_mode: "HTML" });
    return msg.message_id;
  }

  const captionFits = visibleLength(text) <= CAPTION_LIMIT;
  const caption = captionFits && text ? html : undefined;
  let firstId: number;

  if (media.length === 1) {
    const m = media[0];
    const method = m.kind === "video" ? "sendVideo" : "sendPhoto";
    const msg = await tgUpload<{ message_id: number }>(
      method,
      {
        chat_id: chatId,
        caption,
        parse_mode: caption ? "HTML" : undefined,
        [m.kind]: "attach://file0",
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

  if (!captionFits) await tg("sendMessage", { chat_id: chatId, text: html, parse_mode: "HTML" });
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
