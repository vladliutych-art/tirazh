"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { PROJECT_COOKIE } from "@/lib/projects";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, getUserId } from "@/lib/supabase/server";

async function setCurrent(projectId: string) {
  (await cookies()).set(PROJECT_COOKIE, projectId, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
}

export async function switchProject(formData: FormData) {
  const id = String(formData.get("project") ?? "");
  const supabase = await createClient();
  // RLS: переключиться можно только на свой проект.
  const { data } = await supabase.from("projects").select("id").eq("id", id).maybeSingle();
  if (data) await setCurrent(data.id);
  revalidatePath("/app", "layout");
}

export type ProjectFormState = { error?: string } | undefined;

export async function createProject(_prev: ProjectFormState, formData: FormData): Promise<ProjectFormState> {
  const userId = await getUserId();
  if (!userId) return { error: "Сессия истекла, войдите снова." };
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Введите название проекта." };
  if (name.length > 80) return { error: "Название не длиннее 80 символов." };

  const supabase = await createClient();
  const { data, error } = await supabase.from("projects").insert({ user_id: userId, name }).select("id").single();
  if (error || !data) return { error: "Не удалось создать проект." };
  await setCurrent(data.id);
  revalidatePath("/app", "layout");
  redirect("/app/projects");
}

export async function renameProject(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim().slice(0, 80);
  if (!name) return;
  const supabase = await createClient();
  await supabase.from("projects").update({ name }).eq("id", id);
  revalidatePath("/app", "layout");
}

export async function setApproval(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const on = formData.get("on") === "1";
  const supabase = await createClient();
  await supabase.from("projects").update({ approval_required: on }).eq("id", id);
  if (!on) {
    // Согласование выключили — ожидающие посты больше не ждут клиента.
    await supabase
      .from("posts")
      .update({ approval_status: null })
      .eq("project_id", id)
      .in("approval_status", ["pending", "changes"]);
  }
  revalidatePath("/app", "layout");
}

// Секрет ссылки читает только сервер, и только после проверки владельца.
async function ownedProjectId(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("projects").select("id").eq("id", id).maybeSingle();
  return data?.id ?? null;
}

export async function getReviewLink(id: string): Promise<string | null> {
  if (!(await ownedProjectId(id))) return null;
  const { data } = await createAdminClient().from("projects").select("review_token").eq("id", id).single();
  return data ? `${process.env.NEXT_PUBLIC_SITE_URL}/review/${data.review_token}` : null;
}

export async function regenerateReviewLink(id: string): Promise<string | null> {
  if (!(await ownedProjectId(id))) return null;
  const token = randomBytes(18).toString("hex");
  await createAdminClient().from("projects").update({ review_token: token }).eq("id", id);
  return `${process.env.NEXT_PUBLIC_SITE_URL}/review/${token}`;
}

export async function deleteProject(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const supabase = await createClient();
  const { count } = await supabase.from("projects").select("id", { count: "exact", head: true });
  if ((count ?? 0) <= 1) return; // последний проект не удаляем

  // Посты удалятся каскадом, а их файлы в хранилище — нет: убираем их сами.
  const { data: posts } = await supabase.from("posts").select("media").eq("project_id", id);
  const paths = (posts ?? []).flatMap((p) =>
    ((p.media ?? []) as { path: string; cover?: string }[]).flatMap((m) => (m.cover ? [m.path, m.cover] : [m.path])),
  );
  if (paths.length) await supabase.storage.from("media").remove(paths);

  await supabase.from("projects").delete().eq("id", id);
  (await cookies()).delete(PROJECT_COOKIE);
  revalidatePath("/app", "layout");
}
