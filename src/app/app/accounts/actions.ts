"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, getUserId } from "@/lib/supabase/server";
import { botUsername } from "@/lib/telegram";

// Создаёт одноразовый код и отправляет пользователя в бота: t.me/bot?start=CODE.
export async function connectTelegram() {
  const userId = await getUserId();
  if (!userId) redirect("/login");

  const code = randomBytes(16).toString("hex");
  // Старые коды не удаляем отдельным запросом: они истекают сами.
  const db = createAdminClient();
  const { error } = await db.from("telegram_link_codes").insert({ code, user_id: userId });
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
