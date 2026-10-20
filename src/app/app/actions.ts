"use server";

import { revalidatePath } from "next/cache";
import { parseMedia, TEXT_LIMIT } from "@/lib/media";
import { publishPost } from "@/lib/publish";
import { createClient, getUserId } from "@/lib/supabase/server";

export type ComposeState = { error?: string; ok?: "published" | "scheduled" } | undefined;

const MAX_SCHEDULE_DAYS = 365;

export async function createAndPublish(_prev: ComposeState, formData: FormData): Promise<ComposeState> {
  const userId = await getUserId();
  if (!userId) return { error: "Сессия истекла, войдите снова." };

  const text = String(formData.get("text") ?? "").trim();
  const accountIds = formData.getAll("accounts").map(String);
  const media = parseMedia(formData.get("media"), userId);
  if (typeof media === "string") return { error: media };
  if (!text && !media.length) return { error: "Напишите текст или добавьте фото и видео." };
  if (!accountIds.length) return { error: "Выберите хотя бы один аккаунт." };
  if (text.length > TEXT_LIMIT) return { error: `Текст длиннее ${TEXT_LIMIT} символов.` };

  // Время приходит из браузера уже в UTC (ISO), с учётом часового пояса пользователя.
  const rawSchedule = String(formData.get("scheduled_at") ?? "");
  let scheduledAt: Date | null = null;
  if (rawSchedule) {
    scheduledAt = new Date(rawSchedule);
    if (Number.isNaN(scheduledAt.getTime())) return { error: "Не удалось прочитать дату публикации." };
    if (scheduledAt.getTime() < Date.now() + 60_000) return { error: "Выберите время хотя бы на минуту позже текущего." };
    if (scheduledAt.getTime() > Date.now() + MAX_SCHEDULE_DAYS * 86_400_000) {
      return { error: "Планировать можно не дальше чем на год вперёд." };
    }
  }

  const supabase = await createClient();
  const { data: post, error } = await supabase
    .from("posts")
    .insert({
      user_id: userId,
      text,
      media,
      status: scheduledAt ? "scheduled" : "publishing",
      scheduled_at: scheduledAt?.toISOString() ?? null,
    })
    .select("id")
    .single();
  if (error || !post) return { error: "Не удалось сохранить пост." };

  // RLS проверит, что аккаунты принадлежат пользователю.
  const { error: targetsError } = await supabase
    .from("post_targets")
    .insert(accountIds.map((account_id) => ({ post_id: post.id, account_id, user_id: userId })));
  if (targetsError) {
    await supabase.from("posts").delete().eq("id", post.id);
    return { error: "Не удалось выбрать аккаунты. Обновите страницу." };
  }

  if (!scheduledAt) await publishPost(post.id);
  revalidatePath("/app");
  return { ok: scheduledAt ? "scheduled" : "published" };
}

export async function retryPost(formData: FormData) {
  const postId = String(formData.get("id") ?? "");
  const supabase = await createClient();
  // Проверяем владельца через RLS, прежде чем публиковать секретным ключом.
  const { data: post } = await supabase.from("posts").select("id").eq("id", postId).maybeSingle();
  if (!post) return;
  await publishPost(post.id);
  revalidatePath("/app");
}

// «Опубликовать сейчас» для запланированного поста.
export async function publishScheduledNow(formData: FormData) {
  const postId = String(formData.get("id") ?? "");
  const supabase = await createClient();
  // Забираем пост из очереди, только если он ещё запланирован (и он наш — RLS).
  const { data: claimed } = await supabase
    .from("posts")
    .update({ status: "publishing" })
    .eq("id", postId)
    .eq("status", "scheduled")
    .select("id");
  if (!claimed?.length) return;
  await publishPost(postId);
  revalidatePath("/app");
}

export async function cancelScheduled(formData: FormData) {
  const postId = String(formData.get("id") ?? "");
  const supabase = await createClient();
  const { data: post } = await supabase
    .from("posts")
    .delete()
    .eq("id", postId)
    .eq("status", "scheduled")
    .select("media")
    .maybeSingle();
  // Файлы отменённого поста больше не нужны.
  const paths = ((post?.media ?? []) as { path: string }[]).map((m) => m.path);
  if (paths.length) await supabase.storage.from("media").remove(paths);
  revalidatePath("/app");
}
