import { toPlainText } from "@/lib/formatting";
import { Suspense } from "react";
import { CalendarView, type CalendarPost } from "@/components/calendar-view";
import { canEdit, getCurrentProject } from "@/lib/projects";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Календарь — Тираж" };
// Публикация с видео в Instagram может идти минутами — даём серверным действиям страницы до 5 минут.
export const maxDuration = 300;

type Row = {
  id: string;
  text: string;
  status: string;
  media: unknown[];
  created_at: string;
  scheduled_at: string | null;
  approval_status: string | null;
  post_targets: { published_at: string | null; social_accounts: { platform: string } | null }[];
};

export default function CalendarPage({ searchParams }: PageProps<"/app/calendar">) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Календарь</h1>
        <p className="mt-1 text-sm text-muted">Контент-план: что запланировано и что уже вышло.</p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted">Загрузка…</p>}>
        <CalendarContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function CalendarContent({ searchParams }: Pick<PageProps<"/app/calendar">, "searchParams">) {
  // createClient() помечает рендер как «на запросе» — после этого можно брать текущую дату.
  const supabase = await createClient();
  const project = await getCurrentProject();
  const sp = await searchParams;
  const view = sp.view === "week" ? "week" : "month";
  // Без явного выбора вид решает браузер: на телефоне — неделя списком.
  const viewChosen = sp.view === "week" || sp.view === "month";
  const anchor = typeof sp.d === "string" && isDay(sp.d) ? sp.d : new Date().toISOString().slice(0, 10);

  // Берём с запасом ±45 дней: точная разбивка по местным дням — в браузере.
  const center = new Date(`${anchor}T12:00:00Z`).getTime();
  const from = new Date(center - 45 * 86_400_000).toISOString();
  const to = new Date(center + 45 * 86_400_000).toISOString();

  const columns = "id, text, status, media, created_at, scheduled_at, approval_status, post_targets(published_at, social_accounts(platform))";
  const [{ data: scheduled }, { data: published }] = await Promise.all([
    supabase.from("posts").select(columns).eq("project_id", project.id).eq("status", "scheduled").gte("scheduled_at", from).lte("scheduled_at", to).returns<Row[]>(),
    supabase
      .from("posts")
      .select(columns)
      .eq("project_id", project.id)
      .in("status", ["published", "partial", "failed", "publishing"])
      .gte("created_at", from)
      .lte("created_at", to)
      .returns<Row[]>(),
  ]);

  const posts: CalendarPost[] = [...(scheduled ?? []), ...(published ?? [])].map((p) => ({
    id: p.id,
    text: toPlainText(p.text),
    status: p.status === "scheduled" && p.approval_status && p.approval_status !== "approved" ? `approval_${p.approval_status}` : p.status,
    at: p.status === "scheduled" ? p.scheduled_at! : firstPublished(p) ?? p.scheduled_at ?? p.created_at,
    platforms: [...new Set(p.post_targets.map((t) => t.social_accounts?.platform).filter((x): x is string => !!x))],
    hasMedia: (p.media ?? []).length > 0,
  }));

  return <CalendarView posts={posts} view={view} viewChosen={viewChosen} anchor={anchor} editable={canEdit(project.role)} />;
}

function firstPublished(p: Row) {
  return p.post_targets.map((t) => t.published_at).filter((x): x is string => !!x).sort()[0] ?? null;
}

// Настоящая дата ГГГГ-ММ-ДД: `2026-13-01` или `2026-02-31` из адреса не должны ронять страницу.
function isDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T12:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}
