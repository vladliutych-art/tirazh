import { Suspense } from "react";
import { listAllUsers, requireAdmin } from "@/lib/admin";
import { createAdminClient } from "@/lib/supabase/admin";

const PLATFORMS: Record<string, string> = { telegram: "Telegram", vk: "VK", instagram: "Instagram", threads: "Threads" };

export default function AdminSummaryPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Сводка</h1>
      <Suspense fallback={<div className="card h-64 animate-pulse" />}>
        <Summary />
      </Suspense>
    </div>
  );
}

async function Summary() {
  await requireAdmin();
  const { tiles, byPlatform } = await loadSummary();
  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map((t) => (
          <div key={t.label} className="card p-4">
            <p className="text-xs text-muted">{t.label}</p>
            <p className={`mt-1 text-2xl font-bold tabular-nums ${t.warn ? "text-accent" : ""}`}>{t.value}</p>
            {t.hint && <p className="text-xs text-muted">{t.hint}</p>}
          </div>
        ))}
      </div>
      <section className="card space-y-3 p-5">
        <h2 className="font-semibold">Соцсети по платформам</h2>
        {byPlatform.size === 0 ? (
          <p className="text-sm text-muted">Пока ни одной.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {[...byPlatform].sort((a, b) => b[1] - a[1]).map(([p, n]) => (
              <li key={p} className="flex justify-between">
                <span>{PLATFORMS[p] ?? p}</span>
                <span className="tabular-nums text-muted">{n}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// Цифры по всему сервису (время — по часам сервера).
async function loadSummary() {
  const db = createAdminClient();
  const now = Date.now();
  const days = (n: number) => new Date(now - n * 86400000).toISOString();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);

  const count = { count: "exact" as const, head: true };
  const [users, projects, { data: accounts }, publishedToday, publishedMonth, failedMonth, scheduled] = await Promise.all([
    listAllUsers(),
    db.from("projects").select("id", count),
    db.from("social_accounts").select("platform, is_active"),
    db.from("post_targets").select("id", count).eq("status", "published").gte("published_at", today.toISOString()),
    db.from("post_targets").select("id", count).eq("status", "published").gte("published_at", monthStart.toISOString()),
    db.from("posts").select("id", count).in("status", ["failed", "partial"]).gte("created_at", monthStart.toISOString()),
    db.from("posts").select("id", count).eq("status", "scheduled"),
  ]);

  const byPlatform = new Map<string, number>();
  for (const a of accounts ?? []) byPlatform.set(a.platform, (byPlatform.get(a.platform) ?? 0) + 1);
  const inactive = (accounts ?? []).filter((a) => !a.is_active).length;

  const tiles = [
    { label: "Пользователей", value: users.length },
    { label: "Новых за 7 дней", value: users.filter((u) => u.created_at >= days(7)).length },
    { label: "Новых за 30 дней", value: users.filter((u) => u.created_at >= days(30)).length },
    { label: "Активны за 7 дней", value: users.filter((u) => (u.last_sign_in_at ?? "") >= days(7)).length },
    { label: "Проектов", value: projects.count ?? 0 },
    { label: "Подключено соцсетей", value: accounts?.length ?? 0, hint: inactive ? `${inactive} отключено` : undefined },
    { label: "Публикаций сегодня", value: publishedToday.count ?? 0 },
    { label: "Публикаций за месяц", value: publishedMonth.count ?? 0 },
    { label: "Постов с ошибкой за месяц", value: failedMonth.count ?? 0, warn: (failedMonth.count ?? 0) > 0 },
    { label: "Ждут публикации", value: scheduled.count ?? 0 },
  ];

  return { tiles, byPlatform };
}
