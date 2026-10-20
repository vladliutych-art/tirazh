"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, getUserId } from "@/lib/supabase/server";
import { getCurrentProject } from "@/lib/projects";
import { saveAccountToken } from "@/lib/secrets";
import { botUsername } from "@/lib/telegram";
import { explainVkError, groupForToken } from "@/lib/vk";

// Создаёт одноразовый код и отправляет пользователя в бота: t.me/bot?start=CODE.
export async function connectTelegram() {
  const userId = await getUserId();
  if (!userId) redirect("/login");
  const project = await getCurrentProject();
  if (project.role !== "owner") return;

  const code = randomBytes(16).toString("hex");
  // Старые коды не удаляем отдельным запросом: они истекают сами.
  const db = createAdminClient();
  // Каналы, добавленные после этой привязки, попадут в текущий проект.
  const { error } = await db.from("telegram_link_codes").insert({ code, user_id: userId, project_id: project.id });
  if (error) throw new Error("Не удалось создать ссылку привязки");

  redirect(`https://t.me/${botUsername()}?start=${code}`);
}

export async function removeAccount(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const supabase = await createClient();
  // RLS не даст удалить чужой аккаунт.
  await supabase.from("social_accounts").delete().eq("id", id);
  revalidatePath("/app/accounts");
}

export type VkConnectState = { error?: string; ok?: string } | undefined;

// Подключение группы VK по ключу сообщества (Управление → Работа с API).
export async function connectVk(_prev: VkConnectState, formData: FormData): Promise<VkConnectState> {
  const userId = await getUserId();
  if (!userId) return { error: "Сессия истекла, войдите снова." };

  const token = String(formData.get("token") ?? "").trim();
  if (!/^vk1\.a\.[\w.-]{20,}$/.test(token) && token.length < 40) {
    return { error: "Это не похоже на ключ доступа VK. Скопируйте ключ целиком." };
  }

  const project = await getCurrentProject();
  if (project.role !== "owner") return { error: "Подключать каналы может только владелец проекта." };

  let group;
  try {
    group = await groupForToken(token);
  } catch (err) {
    return { error: explainVkError(err) };
  }

  const db = createAdminClient();
  const { data: account, error } = await db
    .from("social_accounts")
    .upsert(
      {
        user_id: userId,
        project_id: project.id,
        platform: "vk",
        external_id: String(group.id),
        title: group.name,
        username: group.screen_name ?? null,
        is_active: true,
      },
      { onConflict: "user_id,platform,external_id" },
    )
    .select("id")
    .single();
  if (error || !account) return { error: "Не удалось сохранить группу." };

  await saveAccountToken(account.id, token);
  revalidatePath("/app/accounts");
  return { ok: `Группа «${group.name}» подключена.` };
}

// Перенос канала в другой проект.
export async function moveAccount(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const projectId = String(formData.get("project_id") ?? "");
  const supabase = await createClient();
  // RLS проверит, что и канал, и проект — свои.
  await supabase.from("social_accounts").update({ project_id: projectId }).eq("id", id);
  revalidatePath("/app", "layout");
}
