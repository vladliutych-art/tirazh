"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseTexts, visibleLength } from "@/lib/formatting";
import { MEDIA_BUCKET, parseMedia, TEXT_LIMIT } from "@/lib/media";
import { publishPost } from "@/lib/publish";
import type { ActionState } from "@/components/action-form";
import { isConfirmed } from "@/lib/confirm";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, getUserId } from "@/lib/supabase/server";

export type ComposeState = { error?: string; ok?: "published" | "scheduled" | "draft" | "approval"; postId?: string } | undefined;

type Intent = "publish" | "schedule" | "draft";

const MAX_SCHEDULE_DAYS = 365;

// Создаёт новый пост или сохраняет изменения черновика/запланированного.
// intent: publish — сразу, schedule — по времени, draft — просто сохранить.
export async function savePost(_prev: ComposeState, formData: FormData): Promise<ComposeState> {
  const userId = await getUserId();
  if (!userId) return { error: "Сессия истекла, войдите снова." };

  const postId = String(formData.get("post_id") ?? "") || null;
  const projectId = String(formData.get("project_id") ?? "");
  const intent = (String(formData.get("intent") ?? "publish") as Intent);
  const text = String(formData.get("text") ?? "").trim();
  const accountIds = formData.getAll("accounts").map(String);
  const supabase = await createClient();

  // Пост для существующего: только черновик или запланированный, и только с правом редактирования (RLS).
  const { data: old } = postId
    ? await supabase
        .from("posts")
        .select("text, texts, media, approval_status")
        .eq("id", postId)
        .in("status", ["draft", "scheduled"])
        .maybeSingle()
    : { data: null };
  if (postId && !old) return { error: "Пост уже опубликован или удалён. Обновите страницу." };

  const media = parseMedia(formData.get("media"), userId, new Set(allPaths((old?.media ?? []) as MediaRef[])));
  if (typeof media === "string") return { error: media };
  const texts = parseTexts(formData.get("texts"));
  for (const t of [text, ...Object.values(texts)]) {
    if (visibleLength(t) > TEXT_LIMIT) return { error: `Текст длиннее ${TEXT_LIMIT} символов.` };
  }

  if (intent === "draft") {
    if (!text && !media.length) return { error: "Пустой черновик сохранять незачем — напишите хоть пару слов." };
  } else {
    if (!text && !media.length) return { error: "Напишите текст или добавьте фото и видео." };
    if (!accountIds.length) return { error: "Выберите хотя бы один аккаунт." };
  }

  let scheduledAt: Date | null = null;
  if (intent === "schedule") {
    scheduledAt = new Date(String(formData.get("scheduled_at") ?? ""));
    if (Number.isNaN(scheduledAt.getTime())) return { error: "Выберите дату и время публикации." };
    if (scheduledAt.getTime() < Date.now() + 60_000) return { error: "Выберите время хотя бы на минуту позже текущего." };
    if (scheduledAt.getTime() > Date.now() + MAX_SCHEDULE_DAYS * 86_400_000) {
      return { error: "Планировать можно не дальше чем на год вперёд." };
    }
  }

  // RLS: проект должен быть доступен пользователю.
  const { data: project } = await supabase.from("projects").select("id, approval_required").eq("id", projectId).maybeSingle();
  if (!project) return { error: "Проект не найден. Обновите страницу." };

  // Аккаунты — только из этого проекта.
  if (accountIds.length) {
    const { data: own } = await supabase.from("social_accounts").select("id").eq("project_id", project.id).in("id", accountIds);
    if ((own ?? []).length !== accountIds.length) return { error: "Часть аккаунтов из другого проекта. Обновите страницу." };
  }

  // Согласование: одобрение сохраняется, только если содержимое не менялось.
  const contentSame =
    !!old && old.text === text && JSON.stringify(old.texts ?? {}) === JSON.stringify(texts) && JSON.stringify(old.media) === JSON.stringify(media);
  const stillApproved = project.approval_required && old?.approval_status === "approved" && contentSame;
  if (intent === "publish" && project.approval_required && !stillApproved) {
    return { error: "В этом проекте пост сначала согласуется с клиентом. Выберите время и отправьте на согласование." };
  }
  const approval_status =
    intent === "draft" || !project.approval_required ? null : stillApproved ? "approved" : "pending";

  const fields = {
    project_id: project.id,
    text,
    texts,
    media,
    status: intent === "publish" ? "publishing" : intent === "schedule" ? "scheduled" : "draft",
    scheduled_at: scheduledAt?.toISOString() ?? null,
    approval_status,
    // Комментарий клиента обнуляем, когда пост уходит на новый круг согласования.
    ...(approval_status === "pending" ? { approval_comment: null, approval_at: null } : {}),
    updated_at: new Date().toISOString(),
  };

  let id: string;
  if (postId && old) {
    // Старые цели удаляем до смены статуса: политика разрешает это только для неопубликованных.
    await supabase.from("post_targets").delete().eq("post_id", postId);
    const { error } = await supabase.from("posts").update(fields).eq("id", postId).in("status", ["draft", "scheduled"]);
    if (error) return { error: "Не удалось сохранить пост." };
    await removeUnusedFiles(old.media as MediaRef[], media);
    id = postId;
  } else {
    const { data: post, error } = await supabase
      .from("posts")
      .insert({ user_id: userId, ...fields })
      .select("id")
      .single();
    if (error || !post) return { error: "Не удалось сохранить пост." };
    id = post.id;
  }

  if (accountIds.length) {
    // RLS проверит, что аккаунты принадлежат пользователю.
    const { error: targetsError } = await supabase
      .from("post_targets")
      .insert(accountIds.map((account_id) => ({ post_id: id, account_id, user_id: userId })));
    if (targetsError) {
      if (!postId) await supabase.from("posts").delete().eq("id", id);
      return { error: "Не удалось выбрать аккаунты. Обновите страницу." };
    }
  }

  if (intent === "publish") await publishPost(id);
  revalidatePath("/app");
  // Из редактора возвращаемся к списку публикаций.
  if (postId) redirect("/app");
  return {
    postId: id,
    ok: intent === "publish" ? "published" : intent === "draft" ? "draft" : approval_status === "pending" ? "approval" : "scheduled",
  };
}

export async function retryPost(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const postId = String(formData.get("id") ?? "");
  const supabase = await createClient();
  // Повторить может только тот, кто вправе править пост (RLS на update), — до публикации секретным ключом.
  const { data: claimed } = await supabase
    .from("posts")
    .update({ status: "publishing", publish_started_at: new Date().toISOString() })
    .eq("id", postId)
    .in("status", ["failed", "partial"])
    // Пост на согласовании повторить нельзя — сначала его одобряет клиент.
    .or("approval_status.is.null,approval_status.eq.approved")
    .select("id");
  if (!claimed?.length) return { error: "Пост уже публикуется или удалён — обновите страницу." };
  await publishPost(postId);
  revalidatePath("/app");
}

// «Опубликовать сейчас» для запланированного поста.
export async function publishScheduledNow(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const postId = String(formData.get("id") ?? "");
  const supabase = await createClient();
  // Забираем пост из очереди, только если он ещё запланирован (и он наш — RLS).
  const { data: claimed } = await supabase
    .from("posts")
    .update({ status: "publishing", publish_started_at: new Date().toISOString() })
    .eq("id", postId)
    .eq("status", "scheduled")
    .or("approval_status.is.null,approval_status.eq.approved")
    .select("id");
  if (!claimed?.length) return { error: "Не вышло: пост ждёт одобрения клиента или уже опубликован. Обновите страницу." };
  await publishPost(postId);
  revalidatePath("/app");
}

// Удаляет черновик или отменяет запланированный пост вместе с его файлами.
export async function deleteUnpublished(formData: FormData) {
  // Из редактора удаляют с подтверждением (в списках «Удалить»/«Отменить» — без него).
  if (formData.get("from") === "editor" && !isConfirmed(formData)) return;
  const postId = String(formData.get("id") ?? "");
  const supabase = await createClient();
  const { data: post } = await supabase
    .from("posts")
    .delete()
    .eq("id", postId)
    .in("status", ["draft", "scheduled"])
    .select("media")
    .maybeSingle();
  if (post) await removeUnusedFiles(post.media as MediaRef[], []);
  revalidatePath("/app");
  if (formData.get("from") === "editor") redirect("/app");
}

// Убирает уже опубликованный пост из истории «Тиража» (в соцсетях он остаётся) вместе с его файлами.
export async function deleteFromHistory(formData: FormData) {
  if (!isConfirmed(formData)) return;
  const postId = String(formData.get("id") ?? "");
  const supabase = await createClient();
  // RLS: удалить может только тот, кто вправе править посты проекта.
  const { data: post } = await supabase
    .from("posts")
    .delete()
    .eq("id", postId)
    .in("status", ["published", "partial", "failed"])
    .select("media, media_removed_at")
    .maybeSingle();
  if (post && !post.media_removed_at) await removeUnusedFiles(post.media as MediaRef[], []);
  revalidatePath("/app");
  revalidatePath("/app/analytics");
}

type MediaRef = { path: string; cover?: string };

function allPaths(list: MediaRef[]) {
  return list.flatMap((m) => (m.cover ? [m.path, m.cover] : [m.path]));
}

// Вызывается только после проверки прав через RLS. Файлы могли загрузить разные
// участники проекта (каждый в свою папку), поэтому удаляем секретным ключом.
async function removeUnusedFiles(before: MediaRef[] | null, after: MediaRef[]) {
  const keep = new Set(allPaths(after));
  const paths = allPaths(before ?? []).filter((p) => !keep.has(p));
  if (!paths.length) return;
  await createAdminClient().storage.from(MEDIA_BUCKET).remove(paths);
}

// Перенос запланированного поста на другую дату (из календаря).
export async function reschedulePost(postId: string, iso: string): Promise<{ error?: string }> {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return { error: "Неверная дата." };
  if (when.getTime() < Date.now() + 60_000) return { error: "Нельзя перенести пост в прошлое." };
  const supabase = await createClient();
  const { data } = await supabase
    .from("posts")
    .update({ scheduled_at: when.toISOString(), updated_at: new Date().toISOString() })
    .eq("id", postId)
    .eq("status", "scheduled")
    .select("id");
  if (!data?.length) return { error: "Пост уже опубликован или удалён." };
  revalidatePath("/app/calendar");
  revalidatePath("/app");
  return {};
}
