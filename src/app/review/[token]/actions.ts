"use server";

import { revalidatePath } from "next/cache";
import { toPlainText } from "@/lib/formatting";
import { createAdminClient } from "@/lib/supabase/admin";
import { tg } from "@/lib/telegram";

// Действия клиента по секретной ссылке проекта. Входа нет — доступ проверяем по токену.

export type ReviewState = { error?: string; done?: "approved" | "changes" } | undefined;

async function findPost(token: string, postId: string) {
  const db = createAdminClient();
  const { data: project } = await db.from("projects").select("id, name").eq("review_token", token).maybeSingle();
  if (!project) return null;
  const { data: post } = await db
    .from("posts")
    .select("id, text")
    .eq("id", postId)
    .eq("project_id", project.id)
    .eq("status", "scheduled")
    .not("approval_status", "is", null)
    .maybeSingle();
  return post ? { project, post } : null;
}

export async function decide(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const token = String(formData.get("token") ?? "");
  const postId = String(formData.get("post_id") ?? "");
  const decision = formData.get("decision") === "approve" ? "approved" : "changes";
  const comment = String(formData.get("comment") ?? "").trim().slice(0, 1000);
  if (decision === "changes" && !comment) return { error: "Напишите, что поправить." };

  const found = await findPost(token, postId);
  if (!found) return { error: "Пост уже опубликован, удалён или ссылка устарела. Обновите страницу." };

  const db = createAdminClient();
  await db
    .from("posts")
    .update({ approval_status: decision, approval_comment: comment || null, approval_at: new Date().toISOString() })
    .eq("id", postId);

  await notifyOwner(found.project, found.post.text, postId, decision, comment);
  revalidatePath(`/review/${token}`);
  return { done: decision };
}

// Сообщаем SMM-щику в Telegram через бота «Тиража».
async function notifyOwner(
  project: { id: string; name: string },
  text: string,
  postId: string,
  decision: "approved" | "changes",
  comment: string,
) {
  const db = createAdminClient();
  const { data: team } = await db.from("project_members").select("user_id").eq("project_id", project.id).in("role", ["owner", "editor"]);
  const { data: links } = await db
    .from("telegram_links")
    .select("tg_user_id")
    .in("user_id", (team ?? []).map((m) => m.user_id));
  if (!links?.length) return;
  const preview = toPlainText(text).replace(/\s+/g, " ").slice(0, 80) || "пост без текста";
  const head =
    decision === "approved"
      ? `✅ Клиент одобрил пост в проекте «${project.name}»:`
      : `✏️ Клиент просит правки в проекте «${project.name}»:`;
  const lines = [head, `«${preview}${text.length > 80 ? "…" : ""}»`];
  if (comment) lines.push("", `Комментарий: ${comment}`);
  lines.push("", `${process.env.NEXT_PUBLIC_SITE_URL}/app/posts/${postId}`);
  await Promise.all(links.map((l) => tg("sendMessage", { chat_id: l.tg_user_id, text: lines.join("\n") }).catch(() => {})));
}
