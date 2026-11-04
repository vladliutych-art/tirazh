"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/action-form";
import { isConfirmed, NOT_CONFIRMED } from "@/lib/confirm";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, getUserId } from "@/lib/supabase/server";
import { getCurrentProject } from "@/lib/projects";
import { saveAccountToken } from "@/lib/secrets";
import { botUsername } from "@/lib/telegram";
import { explainInstagramError, getProfile } from "@/lib/instagram";
import { explainThreadsError, getThreadsProfile } from "@/lib/threads";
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

export async function removeAccount(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!isConfirmed(formData)) return { error: NOT_CONFIRMED };
  const id = String(formData.get("id") ?? "");
  const supabase = await createClient();
  // RLS не даст удалить чужой аккаунт.
  const { data } = await supabase.from("social_accounts").delete().eq("id", id).select("id");
  if (!data?.length) return { error: "Не удалось отключить: аккаунт уже отключён или у вас нет прав. Обновите страницу." };
  revalidatePath("/app", "layout");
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
        inactive_reason: null,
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
export async function moveAccount(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("id") ?? "");
  const projectId = String(formData.get("project_id") ?? "");
  const supabase = await createClient();
  // RLS проверит, что и канал, и проект — свои.
  const { data } = await supabase.from("social_accounts").update({ project_id: projectId }).eq("id", id).select("id");
  if (!data?.length) return { error: "Не удалось перенести: переносить можно только в свои проекты. Обновите страницу." };
  revalidatePath("/app", "layout");
}

export type TokenConnectState = { error?: string; ok?: string } | undefined;

// Подключение Instagram по токену из кабинета Meta (API setup with Instagram login → Generate token).
export async function connectInstagram(_prev: TokenConnectState, formData: FormData): Promise<TokenConnectState> {
  const userId = await getUserId();
  if (!userId) return { error: "Сессия истекла, войдите снова." };
  const project = await getCurrentProject();
  if (project.role !== "owner") return { error: "Подключать аккаунты может только владелец проекта." };

  const token = String(formData.get("token") ?? "").trim();
  if (token.length < 40) return { error: "Это не похоже на токен Instagram. Скопируйте его целиком." };

  let profile;
  try {
    profile = await getProfile(token);
  } catch (err) {
    return { error: explainInstagramError(err) };
  }
  if (profile.account_type && !["BUSINESS", "MEDIA_CREATOR", "CREATOR"].includes(profile.account_type)) {
    return { error: "Это личный аккаунт. Переключите его на профессиональный («Автор» или «Бизнес») в настройках Instagram." };
  }

  const db = createAdminClient();
  const { data: account, error } = await db
    .from("social_accounts")
    .upsert(
      {
        user_id: userId,
        project_id: project.id,
        platform: "instagram",
        external_id: String(profile.user_id),
        title: `@${profile.username}`,
        username: profile.username,
        is_active: true,
        inactive_reason: null,
      },
      { onConflict: "user_id,platform,external_id" },
    )
    .select("id")
    .single();
  if (error || !account) return { error: "Не удалось сохранить аккаунт." };

  await saveAccountToken(account.id, token);
  revalidatePath("/app/accounts");
  return { ok: `Instagram @${profile.username} подключён.` };
}

// Подключение Threads по токену из кабинета Meta (Доступ к Threads API → тестировщик → Generate token).
export async function connectThreads(_prev: TokenConnectState, formData: FormData): Promise<TokenConnectState> {
  const userId = await getUserId();
  if (!userId) return { error: "Сессия истекла, войдите снова." };
  const project = await getCurrentProject();
  if (project.role !== "owner") return { error: "Подключать аккаунты может только владелец проекта." };

  const token = String(formData.get("token") ?? "").trim();
  if (token.length < 40) return { error: "Это не похоже на токен Threads. Скопируйте его целиком." };

  let profile;
  try {
    profile = await getThreadsProfile(token);
  } catch (err) {
    return { error: explainThreadsError(err) };
  }

  const db = createAdminClient();
  const { data: account, error } = await db
    .from("social_accounts")
    .upsert(
      {
        user_id: userId,
        project_id: project.id,
        platform: "threads",
        external_id: String(profile.id),
        title: `@${profile.username}`,
        username: profile.username,
        is_active: true,
        inactive_reason: null,
      },
      { onConflict: "user_id,platform,external_id" },
    )
    .select("id")
    .single();
  if (error || !account) return { error: "Не удалось сохранить профиль." };

  await saveAccountToken(account.id, token);
  revalidatePath("/app/accounts");
  return { ok: `Threads @${profile.username} подключён.` };
}
