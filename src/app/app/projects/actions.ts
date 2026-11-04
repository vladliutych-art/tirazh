"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/action-form";
import { isConfirmed, NOT_CONFIRMED } from "@/lib/confirm";
import { MEDIA_BUCKET } from "@/lib/media";
import { getProjects, getRole, PROJECT_COOKIE, type Role } from "@/lib/projects";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, getUserId } from "@/lib/supabase/server";

async function setCurrent(projectId: string) {
  (await cookies()).set(PROJECT_COOKIE, projectId, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
}

async function isOwner(projectId: string) {
  return (await getRole(projectId)) === "owner";
}

export async function switchProject(formData: FormData) {
  const id = String(formData.get("project") ?? "");
  // Переключиться можно только на проект, где пользователь — участник.
  if (await getRole(id)) await setCurrent(id);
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

// Переименование и согласование — только владелец (RLS на update это и проверяет).
export async function renameProject(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim().slice(0, 80);
  if (!name) return { error: "Введите название проекта." };
  const supabase = await createClient();
  const { data } = await supabase.from("projects").update({ name }).eq("id", id).select("id");
  if (!data?.length) return { error: "Переименовать проект может только владелец." };
  revalidatePath("/app", "layout");
}

export async function setApproval(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = String(formData.get("id") ?? "");
  const on = formData.get("on") === "1";
  if (!(await isOwner(id))) return { error: "Менять согласование может только владелец проекта." };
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

// Секрет ссылки клиента выдаём только владельцу.
export async function getReviewLink(id: string): Promise<string | null> {
  if (!(await isOwner(id))) return null;
  const { data } = await createAdminClient().from("projects").select("review_token").eq("id", id).single();
  return data ? `${process.env.NEXT_PUBLIC_SITE_URL}/review/${data.review_token}` : null;
}

export async function regenerateReviewLink(id: string): Promise<string | null> {
  if (!(await isOwner(id))) return null;
  const token = randomBytes(18).toString("hex");
  await createAdminClient().from("projects").update({ review_token: token }).eq("id", id);
  return `${process.env.NEXT_PUBLIC_SITE_URL}/review/${token}`;
}

export async function deleteProject(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!isConfirmed(formData)) return { error: NOT_CONFIRMED };
  const id = String(formData.get("id") ?? "");
  const { projects } = await getProjects();
  if (projects.find((p) => p.id === id)?.role !== "owner") return { error: "Удалить проект может только владелец." };
  if (projects.filter((p) => p.role === "owner").length <= 1) {
    return { error: "Нельзя удалить единственный свой проект — сначала создайте другой." };
  }

  // Посты удалятся каскадом, а их файлы в хранилище (у разных участников) — нет.
  const db = createAdminClient();
  const { data: posts } = await db.from("posts").select("media").eq("project_id", id);
  const paths = (posts ?? []).flatMap((p) =>
    ((p.media ?? []) as { path: string; cover?: string }[]).flatMap((m) => (m.cover ? [m.path, m.cover] : [m.path])),
  );
  const { data: project } = await db.from("projects").select("logo_path").eq("id", id).single();
  if (project?.logo_path) paths.push(project.logo_path);
  if (paths.length) await db.storage.from(MEDIA_BUCKET).remove(paths);

  const supabase = await createClient();
  await supabase.from("projects").delete().eq("id", id);
  (await cookies()).delete(PROJECT_COOKIE);
  revalidatePath("/app", "layout");
}

// --- команда ---

export async function createInvite(projectId: string, role: Role): Promise<{ url?: string; error?: string }> {
  const userId = await getUserId();
  if (!userId || !(await isOwner(projectId))) return { error: "Приглашать может только владелец проекта." };
  if (role !== "editor" && role !== "viewer") return { error: "Неверная роль." };
  const token = randomBytes(18).toString("hex");
  const { error } = await createAdminClient()
    .from("project_invites")
    .insert({ token, project_id: projectId, role, created_by: userId });
  if (error) return { error: "Не удалось создать приглашение." };
  revalidatePath("/app/projects");
  return { url: `${process.env.NEXT_PUBLIC_SITE_URL}/invite/${token}` };
}

export async function revokeInvite(formData: FormData) {
  const projectId = String(formData.get("project_id") ?? "");
  const token = String(formData.get("token") ?? "");
  if (!(await isOwner(projectId))) return;
  await createAdminClient().from("project_invites").delete().eq("token", token).eq("project_id", projectId).is("used_by", null);
  revalidatePath("/app/projects");
}

export async function changeRole(formData: FormData) {
  const projectId = String(formData.get("project_id") ?? "");
  const memberId = String(formData.get("user_id") ?? "");
  const role = String(formData.get("role") ?? "");
  if (!(await isOwner(projectId)) || (role !== "editor" && role !== "viewer")) return;
  // Роль владельца не меняем.
  await createAdminClient()
    .from("project_members")
    .update({ role })
    .eq("project_id", projectId)
    .eq("user_id", memberId)
    .neq("role", "owner");
  revalidatePath("/app", "layout");
}

export async function removeMember(formData: FormData) {
  if (!isConfirmed(formData)) return;
  const projectId = String(formData.get("project_id") ?? "");
  const memberId = String(formData.get("user_id") ?? "");
  if (!(await isOwner(projectId))) return;
  await createAdminClient().from("project_members").delete().eq("project_id", projectId).eq("user_id", memberId).neq("role", "owner");
  revalidatePath("/app", "layout");
}

export async function leaveProject(formData: FormData) {
  if (!isConfirmed(formData)) return;
  const projectId = String(formData.get("project_id") ?? "");
  const userId = await getUserId();
  if (!userId) return;
  const role = await getRole(projectId);
  if (!role || role === "owner") return; // владелец не уходит из своего проекта — только удаляет его
  await createAdminClient().from("project_members").delete().eq("project_id", projectId).eq("user_id", userId);
  (await cookies()).delete(PROJECT_COOKIE);
  revalidatePath("/app", "layout");
  redirect("/app");
}
