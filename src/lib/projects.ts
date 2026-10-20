import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export const PROJECT_COOKIE = "tirazh_project";

export type Project = { id: string; name: string; approval_required: boolean };

// Проекты пользователя и текущий (из cookie). У нового пользователя создаём первый проект.
// cache() — один запрос на рендер, сколько бы компонентов ни спросили.
export const getProjects = cache(async (): Promise<{ current: Project; projects: Project[] }> => {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub as string | undefined;
  if (!userId) throw new Error("Не выполнен вход");

  let { data: projects } = await supabase
    .from("projects")
    .select("id, name, approval_required")
    .order("created_at", { ascending: true });

  if (!projects?.length) {
    const { data: created } = await supabase
      .from("projects")
      .insert({ user_id: userId, name: "Мой проект" })
      .select("id, name, approval_required")
      .single();
    projects = created ? [created] : [];
  }

  const wanted = (await cookies()).get(PROJECT_COOKIE)?.value;
  const current = projects.find((p) => p.id === wanted) ?? projects[0];
  return { current, projects };
});

export async function getCurrentProject() {
  return (await getProjects()).current;
}
