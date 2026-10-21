import Link from "next/link";
import { Suspense } from "react";
import { AnalyticsView, type StatPost } from "@/components/analytics-view";
import { LocalTime } from "@/components/local-time";
import { SubmitButton } from "@/components/submit-button";
import { toPlainText } from "@/lib/formatting";
import { getCurrentProject } from "@/lib/projects";
import { createClient } from "@/lib/supabase/server";
import { refreshStats } from "./actions";

export const metadata = { title: "Аналитика — Тираж" };

const PERIODS = [7, 30] as const;

type Row = {
  id: string;
  post_id: string;
  published_at: string;
  social_accounts: { title: string; platform: string } | null;
  posts: { text: string; project_id: string } | null;
  post_stats: { views: number; reactions: number; forwards: number; comments: number; fetched_at: string } | null;
};

export default function AnalyticsPage({ searchParams }: PageProps<"/app/analytics">) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Аналитика</h1>
        <p className="mt-1 text-sm text-muted">Просмотры, реакции и пересылки опубликованных постов текущего проекта.</p>
      </div>
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <AnalyticsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function AnalyticsContent({ searchParams }: Pick<PageProps<"/app/analytics">, "searchParams">) {
  const supabase = await createClient();
  const project = await getCurrentProject();
  const { days: raw } = await searchParams;
  const days = PERIODS.find((d) => String(d) === raw) ?? 30;
  const since = daysAgo(days);

  const { data } = await supabase
    .from("post_targets")
    .select("id, post_id, published_at, social_accounts(title, platform), posts!inner(text, project_id), post_stats(views, reactions, forwards, comments, fetched_at)")
    .eq("status", "published")
    .eq("posts.project_id", project.id)
    .gte("published_at", since)
    .returns<Row[]>();

  const rows = (data ?? []).filter((r) => r.post_stats);
  const posts: StatPost[] = rows.map((r) => ({
    id: r.id,
    postId: r.post_id,
    at: r.published_at,
    text: toPlainText(r.posts?.text ?? "").replace(/\s+/g, " ").slice(0, 140),
    channel: r.social_accounts?.title ?? "Удалённый канал",
    platform: r.social_accounts?.platform ?? "telegram",
    views: r.post_stats!.views,
    reactions: r.post_stats!.reactions,
    forwards: r.post_stats!.forwards,
    comments: r.post_stats!.comments,
  }));
  const updatedAt = rows.map((r) => r.post_stats!.fetched_at).sort().at(-1);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg border border-border p-0.5 text-sm">
          {PERIODS.map((d) => (
            <Link
              key={d}
              href={`/app/analytics?days=${d}`}
              className={`rounded-md px-3 py-1.5 font-medium ${d === days ? "bg-foreground text-background" : "text-muted hover:text-foreground"}`}
            >
              {d} дней
            </Link>
          ))}
        </div>
        <span className="text-xs text-muted">
          {updatedAt ? <>Обновлено <LocalTime iso={updatedAt} options={{ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }} /></> : "Ещё не обновлялось"}
        </span>
        <form action={refreshStats} className="ml-auto">
          <SubmitButton pendingText="Обновляем…" className="btn-secondary">Обновить сейчас</SubmitButton>
        </form>
      </div>
      <AnalyticsView posts={posts} />
      <p className="text-xs text-muted">
        Telegram: просмотры, реакции, пересылки, комментарии. Instagram: просмотры, лайки, комментарии, репосты и сохранения. Threads: просмотры, лайки, ответы, репосты и цитаты. Статистика собирается за последние 30 дней; VK по ключу сообщества её не отдаёт.
      </p>
    </div>
  );
}

function daysAgo(days: number) {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}
