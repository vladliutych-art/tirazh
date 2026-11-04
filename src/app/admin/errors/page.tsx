import { Suspense } from "react";
import { LocalTime } from "@/components/local-time";
import { toPlainText } from "@/lib/formatting";
import { listAllUsers, requireAdmin } from "@/lib/admin";
import { createAdminClient } from "@/lib/supabase/admin";

const PLATFORMS: Record<string, string> = { telegram: "Telegram", vk: "VK", instagram: "Instagram", threads: "Threads" };

type FailedPost = {
  id: string;
  user_id: string;
  text: string;
  created_at: string;
  scheduled_at: string | null;
  post_targets: { status: string; error: string | null; account: { title: string; platform: string } | null }[];
};

export default function AdminErrorsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Ошибки публикаций</h1>
        <p className="mt-1 text-sm text-muted">Последние 50 постов, которые не вышли хотя бы в одну соцсеть.</p>
      </div>
      <Suspense fallback={<div className="card h-64 animate-pulse" />}>
        <Errors />
      </Suspense>
    </div>
  );
}

async function Errors() {
  await requireAdmin();
  const db = createAdminClient();
  const [users, { data: posts }] = await Promise.all([
    listAllUsers(),
    db
      .from("posts")
      .select("id, user_id, text, created_at, scheduled_at, post_targets(status, error, account:social_accounts(title, platform))")
      .in("status", ["failed", "partial"])
      .order("created_at", { ascending: false })
      .limit(50)
      .returns<FailedPost[]>(),
  ]);
  const emails = new Map(users.map((u) => [u.id, u.email ?? "—"]));

  if (!posts?.length) return <p className="card p-6 text-sm text-muted">Ошибок нет.</p>;

  return (
    <ul className="space-y-3">
      {posts.map((p) => (
        <li key={p.id} className="card space-y-2 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
            <span className="font-medium">{emails.get(p.user_id) ?? "удалённый пользователь"}</span>
            <span className="text-muted"><LocalTime iso={p.scheduled_at ?? p.created_at} /></span>
          </div>
          <p className="line-clamp-2 text-sm text-muted">{toPlainText(p.text) || "(без текста)"}</p>
          <ul className="space-y-1 text-sm">
            {p.post_targets.filter((t) => t.status === "failed").map((t, i) => (
              <li key={i}>
                <span className="font-medium">{t.account ? `${PLATFORMS[t.account.platform] ?? t.account.platform} · ${t.account.title}` : "Аккаунт удалён"}:</span>{" "}
                <span className="text-danger">{t.error ?? "без описания"}</span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
