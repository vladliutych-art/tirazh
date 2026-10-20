import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export const PROJECT_COOKIE = "tirazh_project";

export type Role = "owner" | "editor" | "viewer";
export type Project = { id: string; name: string; approval_required: boolean; role: Role };

export const ROLE_NAMES: Record<Role, string> = { owner: "Владелец", editor: "Редактор", viewer: "Наблюдатель" };

export function canEdit(role: Role) {
  return role === "owner" || role === "editor";
}

// Проекты пользователя (свои и общие) и текущий (из cookie). Новому пользователю — первый проект.
// cache() — один запрос на рендер, сколько бы компонентов ни спросили.
export const getProjects = cache(async (): Promise<{ current: Project; projects: Project[]; userId: string }> => {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub as string | undefined;
  if (!userId) throw new Error("Не выполнен вход");

  const load = async () => {
    const { data } = await supabase
      .from("project_members")
      .select("role, projects(id, name, approval_required, created_at)")
      .eq("user_id", userId);
    return (data ?? [])
      .map((m) => {
        const p = m.projects as unknown as { id: string; name: string; approval_required: boolean; created_at: string } | null;
        return p ? { id: p.id, name: p.name, approval_required: p.approval_required, role: m.role as Role, created_at: p.created_at } : null;
      })
      .filter((p): p is Project & { created_at: string } => !!p)
      // Сначала свои проекты, потом общие; внутри — по дате создания.
      .sort((a, b) => Number(b.role === "owner") - Number(a.role === "owner") || a.created_at.localeCompare(b.created_at))
      .map((p) => ({ id: p.id, name: p.name, approval_required: p.approval_required, role: p.role }));
  };

  let projects = await load();
  if (!projects.length) {
    await supabase.from("projects").insert({ user_id: userId, name: "Мой проект" });
    projects = await load();
  }

  const wanted = (await cookies()).get(PROJECT_COOKIE)?.value;
  const current = projects.find((p) => p.id === wanted) ?? projects[0];
  return { current, projects, userId };
});

export async function getCurrentProject() {
  return (await getProjects()).current;
}

// Роль пользователя в конкретном проекте (для проверок в server actions).
export async function getRole(projectId: string): Promise<Role | null> {
  const { projects } = await getProjects();
  return projects.find((p) => p.id === projectId)?.role ?? null;
}
