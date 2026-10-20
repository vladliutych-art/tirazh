"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { PROJECT_COOKIE } from "@/lib/projects";
import { createAdminClient } from "@/lib/supabase/admin";
import { getUserId } from "@/lib/supabase/server";

export async function acceptInvite(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const userId = await getUserId();
  if (!userId) redirect(`/login?next=${encodeURIComponent(`/invite/${token}`)}`);

  const db = createAdminClient();
  // Забираем приглашение одним запросом: второй раз им воспользоваться нельзя.
  const { data: invite } = await db
    .from("project_invites")
    .update({ used_by: userId, used_at: new Date().toISOString() })
    .eq("token", token)
    .is("used_by", null)
    .gt("expires_at", new Date().toISOString())
    .select("project_id, role")
    .maybeSingle();
  if (!invite) redirect(`/invite/${token}?error=used`);

  // Если человек уже в проекте (например, владелец открыл свою ссылку) — роль не меняем.
  const { data: existing } = await db
    .from("project_members")
    .select("role")
    .eq("project_id", invite.project_id)
    .eq("user_id", userId)
    .maybeSingle();
  if (!existing) {
    await db.from("project_members").insert({ project_id: invite.project_id, user_id: userId, role: invite.role });
  }

  (await cookies()).set(PROJECT_COOKIE, invite.project_id, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  redirect("/app");
}
