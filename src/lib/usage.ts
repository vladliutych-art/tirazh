import "server-only";
import { getProjects } from "@/lib/projects";
import { createClient } from "@/lib/supabase/server";

type MediaRef = { kind: string; width?: number; height?: number };

// Клип из видеостудии узнаём по вертикальному видео.
function isVerticalVideo(m: MediaRef) {
  return m.kind === "video" && !!m.width && !!m.height && m.height > m.width;
}

// Использование сервиса пользователем: для чек-листа новичка и страницы тарифа.
export async function getUsage() {
  const { projects, userId } = await getProjects();
  const owned = projects.filter((p) => p.role === "owner");
  const ownedIds = owned.map((p) => p.id);
  const allIds = projects.map((p) => p.id);
  const supabase = await createClient();
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const [{ data: accounts }, { data: posts }, { data: members }] = await Promise.all([
    supabase.from("social_accounts").select("project_id").in("project_id", allIds),
    supabase.from("posts").select("status, scheduled_at, media, created_at, project_id").eq("user_id", userId),
    supabase.from("project_members").select("project_id, role").in("project_id", ownedIds),
  ]);

  const mine = posts ?? [];
  const thisMonth = mine.filter((p) => new Date(p.created_at) >= monthStart);
  const published = (p: { status: string }) => ["published", "partial"].includes(p.status);

  return {
    projectsOwned: owned.length,
    channelsOwned: (accounts ?? []).filter((a) => ownedIds.includes(a.project_id)).length,
    postsThisMonth: thisMonth.filter(published).length,
    clipsThisMonth: thisMonth.filter((p) => ((p.media ?? []) as MediaRef[]).some(isVerticalVideo)).length,
    teamInvited: (members ?? []).filter((m) => m.role !== "owner").length,
    // Для чек-листа
    hasChannel: (accounts ?? []).length > 0,
    hasPublished: mine.some(published),
    hasScheduled: mine.some((p) => !!p.scheduled_at),
    hasClip: mine.some((p) => ((p.media ?? []) as MediaRef[]).some(isVerticalVideo)),
    hasClientOrTeam: owned.some((p) => p.approval_required) || (members ?? []).some((m) => m.role !== "owner"),
  };
}
