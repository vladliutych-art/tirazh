import "server-only";
import { CAPTION_LIMIT, MEDIA_BUCKET, type MediaItem } from "@/lib/media";
import { createAdminClient } from "@/lib/supabase/admin";
import { explainTelegramError, tg, tgUpload } from "@/lib/telegram";

type Target = {
  id: string;
  status: string;
  account: { platform: string; external_id: string; is_active: boolean } | null;
};

type LoadedMedia = MediaItem & { blob: Blob; filename: string };

// Публикует пост во все его соцсети и записывает результат по каждой.
// Повторный вызов отправляет только то, что ещё не опубликовано.
export async function publishPost(postId: string) {
  const db = createAdminClient();

  const { data: post } = await db.from("posts").select("id, text, media").eq("id", postId).single();
  if (!post) throw new Error("Пост не найден");

  await db.from("posts").update({ status: "publishing" }).eq("id", postId);

  const { data: targets } = await db
    .from("post_targets")
    .select("id, status, account:social_accounts(platform, external_id, is_active)")
    .eq("post_id", postId)
    .returns<Target[]>();

  const pending = (targets ?? []).filter((t) => t.status !== "published");
  // Файлы скачиваем один раз и отправляем во все соцсети.
  const media = pending.length ? await loadMedia((post.media ?? []) as MediaItem[]) : [];

  for (const target of pending) {
    const result =
      typeof media === "string" ? failed(media) : await publishTo(target, post.text, media);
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
    loaded.push({ ...item, blob: data, filename: item.path.split("/").pop() ?? "file" });
  }
  return loaded;
}

async function publishTo(target: Target, text: string, media: LoadedMedia[]) {
  const account = target.account;
  if (!account) return failed("Аккаунт удалён.");
  if (!account.is_active) return failed("Аккаунт отключён: проверьте права бота или переподключите его.");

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

  return failed(`Публикация в ${account.platform} пока не поддерживается.`);
}

// Текст без медиа — обычное сообщение. Одно медиа — фото/видео с подписью.
// Несколько — альбом. Если текст длиннее подписи, он уходит следом отдельно.
async function publishToTelegram(chatId: string, text: string, media: LoadedMedia[]): Promise<number> {
  if (!media.length) {
    const msg = await tg<{ message_id: number }>("sendMessage", { chat_id: chatId, text });
    return msg.message_id;
  }

  const captionFits = text.length <= CAPTION_LIMIT;
  const caption = captionFits && text ? text : undefined;
  let firstId: number;

  if (media.length === 1) {
    const m = media[0];
    const method = m.kind === "video" ? "sendVideo" : "sendPhoto";
    const msg = await tgUpload<{ message_id: number }>(
      method,
      {
        chat_id: chatId,
        caption,
        [m.kind]: "attach://file0",
        ...videoParams(m),
      },
      [{ name: "file0", blob: m.blob, filename: m.filename }],
    );
    firstId = msg.message_id;
  } else {
    const group = media.map((m, i) => ({
      type: m.kind,
      media: `attach://file${i}`,
      ...(i === 0 && caption ? { caption } : {}),
      ...videoParams(m),
    }));
    const msgs = await tgUpload<{ message_id: number }[]>(
      "sendMediaGroup",
      { chat_id: chatId, media: group },
      media.map((m, i) => ({ name: `file${i}`, blob: m.blob, filename: m.filename })),
    );
    firstId = msgs[0].message_id;
  }

  if (!captionFits) await tg("sendMessage", { chat_id: chatId, text });
  return firstId;
}

function videoParams(m: MediaItem) {
  if (m.kind !== "video") return {};
  return { width: m.width, height: m.height, duration: m.duration, supports_streaming: true };
}

function failed(error: string) {
  return { status: "failed", error };
}
