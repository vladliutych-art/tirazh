"use server";

import { revalidatePath } from "next/cache";
import { publishPost } from "@/lib/publish";
import { createClient, getUserId } from "@/lib/supabase/server";

export type ComposeState = { error?: string; ok?: boolean } | undefined;

const TELEGRAM_TEXT_LIMIT = 4096;

export async function createAndPublish(_prev: ComposeState, formData: FormData): Promise<ComposeState> {
  const userId = await getUserId();
  if (!userId) return { error: "Сессия истекла, войдите снова." };

  const text = String(formData.get("text") ?? "").trim();
  const accountIds = formData.getAll("accounts").map(String);
  if (!text) return { error: "Напишите текст поста." };
  if (!accountIds.length) return { error: "Выберите хотя бы один аккаунт." };
  if (text.length > TELEGRAM_TEXT_LIMIT) return { error: `Текст длиннее ${TELEGRAM_TEXT_LIMIT} символов.` };

  const supabase = await createClient();
  const { data: post, error } = await supabase
    .from("posts")
    .insert({ user_id: userId, text, status: "publishing" })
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

  await publishPost(post.id);
  revalidatePath("/app");
  return { ok: true };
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
