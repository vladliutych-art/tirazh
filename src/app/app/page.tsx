import Link from "next/link";
import { Suspense } from "react";
import { Composer } from "@/components/composer";
import { LocalTime } from "@/components/local-time";
import { ScheduledList } from "@/components/scheduled-list";
import { SubmitButton } from "@/components/submit-button";
import { createClient } from "@/lib/supabase/server";
import { retryPost } from "./actions";

export const metadata = { title: "Публикации — Тираж" };

type PostRow = {
  id: string;
  text: string;
  media: { kind: string }[];
  status: string;
  created_at: string;
  scheduled_at: string | null;
  post_targets: {
    id: string;
    status: string;
    error: string | null;
    social_accounts: { title: string } | null;
  }[];
};

const postStatus: Record<string, { label: string; className: string }> = {
  published: { label: "Опубликовано", className: "text-success" },
  partial: { label: "Частично", className: "text-accent" },
  failed: { label: "Ошибка", className: "text-danger" },
  publishing: { label: "Публикуется…", className: "text-muted" },
  scheduled: { label: "Запланировано", className: "text-muted" },
  draft: { label: "Черновик", className: "text-muted" },
};

export default function PostsPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Публикации</h1>
        <p className="mt-1 text-sm text-muted">Напишите пост один раз — он уйдёт во все отмеченные аккаунты.</p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted">Загрузка…</p>}>
        <PostsContent />
      </Suspense>
    </div>
  );
}

async function PostsContent() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub as string;
  const columns = "id, text, media, status, created_at, scheduled_at, post_targets(id, status, error, social_accounts(title))";
  const [{ data: accounts }, { data: scheduled }, { data: posts }] = await Promise.all([
    supabase.from("social_accounts").select("id, title, platform").eq("is_active", true).order("created_at"),
    supabase
      .from("posts")
      .select(columns)
      .eq("status", "scheduled")
      .order("scheduled_at", { ascending: true })
      .returns<PostRow[]>(),
    supabase
      .from("posts")
      .select(columns)
      .neq("status", "scheduled")
      .order("created_at", { ascending: false })
      .limit(30)
      .returns<PostRow[]>(),
  ]);

  return (
    <div className="space-y-8">
      {accounts?.length ? (
        <Composer accounts={accounts} userId={userId} />
      ) : (
        <div className="card p-6 text-sm">
          Сначала подключите хотя бы один канал. <Link href="/app/accounts" className="link">Перейти в «Аккаунты»</Link>
        </div>
      )}

      {scheduled?.length ? (
        <section className="space-y-3">
          <h2 className="font-semibold">Запланировано</h2>
          <ScheduledList
            posts={scheduled.map((p) => ({
              id: p.id,
              text: p.text,
              scheduled_at: p.scheduled_at!,
              mediaSummary: mediaSummary(p.media ?? []),
              accounts: p.post_targets.map((t) => t.social_accounts?.title ?? "Удалённый аккаунт"),
            }))}
          />
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="font-semibold">История</h2>
        {posts?.length ? (
          posts.map((post) => {
            const status = postStatus[post.status] ?? postStatus.draft;
            return (
              <article key={post.id} className="card p-4">
                <div className="flex items-center gap-3 text-sm">
                  <span className={`font-medium ${status.className}`}>{status.label}</span>
                  <span className="text-muted"><LocalTime iso={post.scheduled_at ?? post.created_at} /></span>
                  {(post.status === "failed" || post.status === "partial") && (
                    <form action={retryPost} className="ml-auto">
                      <input type="hidden" name="id" value={post.id} />
                      <SubmitButton pendingText="Повторяем…" className="text-sm font-medium text-accent hover:underline disabled:opacity-60">Повторить</SubmitButton>
                    </form>
                  )}
                </div>
                {post.media?.length > 0 && <p className="mt-2 text-xs text-muted">{mediaSummary(post.media)}</p>}
                {post.text && <p className="mt-2 line-clamp-3 whitespace-pre-line text-sm">{post.text}</p>}
                <ul className="mt-3 space-y-1 text-xs">
                  {post.post_targets.map((t) => (
                    <li key={t.id} className="flex gap-2">
                      <span className={t.status === "published" ? "text-success" : t.status === "failed" ? "text-danger" : "text-muted"}>
                        {t.status === "published" ? "✓" : t.status === "failed" ? "✕" : "…"}
                      </span>
                      <span className="font-medium">{t.social_accounts?.title ?? "Удалённый аккаунт"}</span>
                      {t.error && <span className="text-muted">— {t.error}</span>}
                    </li>
                  ))}
                </ul>
              </article>
            );
          })
        ) : (
          <p className="text-sm text-muted">Здесь появятся ваши публикации.</p>
        )}
      </section>
    </div>
  );
}

function mediaSummary(media: { kind: string }[]) {
  const photos = media.filter((m) => m.kind === "photo").length;
  const videos = media.length - photos;
  return [photos && `📷 ${photos}`, videos && `🎬 ${videos}`].filter(Boolean).join("  ");
}
