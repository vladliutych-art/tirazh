import Link from "next/link";
import { Suspense } from "react";
import { Composer } from "@/components/composer";
import { getCurrentProject } from "@/lib/projects";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Новый пост — Тираж" };
// Публикация с видео в Instagram может идти минутами — даём серверным действиям страницы до 5 минут.
export const maxDuration = 300;

// Новый пост с заранее выбранной датой (из календаря: /app/posts/new?at=ISO).
export default function NewPostPage({ searchParams }: PageProps<"/app/posts/new">) {
  return (
    <div className="space-y-6">
      <Link href="/app/calendar" className="text-sm text-muted hover:text-foreground">← Календарь</Link>
      <h1 className="text-2xl font-bold">Новый пост</h1>
      <Suspense fallback={<p className="text-sm text-muted">Загрузка…</p>}>
        <NewPost searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function NewPost({ searchParams }: Pick<PageProps<"/app/posts/new">, "searchParams">) {
  const { at } = await searchParams;
  const supabase = await createClient();
  const project = await getCurrentProject();
  const [{ data: claims }, { data: accounts }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from("social_accounts").select("id, title, platform, meta_blocked_at").eq("project_id", project.id).eq("is_active", true).order("created_at"),
  ]);
  const scheduledAt = typeof at === "string" && !Number.isNaN(Date.parse(at)) ? at : undefined;

  if (!accounts?.length) {
    return (
      <div className="card p-6 text-sm">
        Сначала подключите хотя бы один канал. <Link href="/app/accounts" className="link">Перейти в «Аккаунты»</Link>
      </div>
    );
  }
  return (
    <Composer
      accounts={accounts}
      userId={claims?.claims?.sub as string}
      project={project}
      initialScheduledAt={scheduledAt}
      historyOnPage={false}
    />
  );
}
