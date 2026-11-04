"use server";

import { revalidatePath } from "next/cache";
import { isAdminEmail, requireAdmin } from "@/lib/admin";
import { isConfirmed } from "@/lib/confirm";
import { createAdminClient } from "@/lib/supabase/admin";

// Бан через Supabase Auth: войти нельзя, данные остаются. ~100 лет = «пока не разблокируют».
const FOREVER = "876000h";

export async function setBlocked(formData: FormData) {
  const me = await requireAdmin();
  if (!isConfirmed(formData)) return;
  const id = String(formData.get("user") ?? "");
  const block = formData.get("block") === "1";
  if (!id || id === me.userId) return;

  const db = createAdminClient();
  const { data } = await db.auth.admin.getUserById(id);
  if (!data.user) return;
  // Других админов из админки не блокируем — только через ADMIN_EMAILS.
  if (block && isAdminEmail(data.user.email)) return;

  await db.auth.admin.updateUserById(id, { ban_duration: block ? FOREVER : "none" });
  revalidatePath("/admin/users");
}
