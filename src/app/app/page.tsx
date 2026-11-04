import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { PostText } from "@/components/post-text";
import { toPlainText } from "@/lib/formatting";
import { Suspense } from "react";
import { Composer } from "@/components/composer";
import { Onboarding } from "@/components/onboarding";
import { LocalTime } from "@/components/local-time";
import { ScheduledList } from "@/components/scheduled-list";
import { SubmitButton } from "@/components/submit-button";
import { canEdit, getCurrentProject } from "@/lib/projects";
import { createClient } from "@/lib/supabase/server";
import { deleteFromHistory, deleteUnpublished, retryPost } from "./actions";

export const metadata = { title: "Публикации — Тираж" };
// Публикация с видео в Instagram может идти минутами — даём серверным действиям страницы до 5 минут.
export const maxDuration = 300;

type PostRow = {
  id: string;
  text: string;
  media: { kind: string }[];
  status: string;
  created_at: string;
  scheduled_at: string | null;
  approval_status: "pending" | "approved" | "changes" | null;
  approval_comment: string | null;
  media_removed_at: string | null;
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

export default function PostsPage({ searchParams }: PageProps<"/app">) {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Публикации</h1>
        <p className="mt-1 text-sm text-muted">Напишите пост один раз — он уйдёт во все отмеченные аккаунты.</p>
      </div>
      <Suspense>
        <ReconnectNotice />
      </Suspense>
      <Suspense>
        <Onboarding />
      </Suspense>
      <Suspense fallback={<p className="text-sm text-muted">Загрузка…</p>}>
        <PostsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

// Аккаунты, которые отвалились (например, истёк доступ Instagram/Threads): посты туда не уйдут.
async function ReconnectNotice() {
  const supabase = await createClient();
  const project = await getCurrentProject();
  const { data } = await supabase
    .from("social_accounts")
    .select("id, title, platform, is_active, inactive_reason, meta_blocked_at")
    .eq("project_id", project.id)
    .or("and(is_active.eq.false,inactive_reason.eq.token),and(is_active.eq.true,meta_blocked_at.not.is.null)");
  if (!data?.length) return null;
  const names: Record<string, string> = { instagram: "Instagram", threads: "Threads" };
  const label = (a: { platform: string; title: string }) => `${names[a.platform] ?? a.platform} ${a.title}`;
  const expired = data.filter((a) => !a.is_active);
  const blocked = data.filter((a) => a.is_active);
  return (
    <>
      {expired.length > 0 && (
        <div className="card border-danger/40 p-4 text-sm">
          <p className="font-medium text-danger">Нужно переподключить: {expired.map(label).join(", ")}</p>
          <p className="mt-1 text-muted">
            Доступ истёк, поэтому посты туда сейчас не уходят.{" "}
            <Link href="/app/accounts" className="link">Подключить заново</Link>
          </p>
        </div>
      )}
      {blocked.length > 0 && (
        <div className="card p-4 text-sm">
          <p className="font-medium text-accent">Meta сейчас блокирует доступ: {blocked.map(label).join(", ")}</p>
          <p className="mt-1 text-muted">Посты туда не уйдут, в остальные соцсети — как обычно. Предупреждение исчезнет само, когда Meta снимет блок.</p>
        </div>
      )}
    </>
  );
}

// История показывается порциями: «Показать ещё» добавляет следующие 30.
const HISTORY_PAGE = 30;
const HISTORY_MAX = 600;

async function PostsContent({ searchParams }: Pick<PageProps<"/app">, "searchParams">) {
  const shown = Math.min(Math.max(Number((await searchParams).history) || HISTORY_PAGE, HISTORY_PAGE), HISTORY_MAX);
  const supabase = await createClient();
  const [{ data: claims }, project] = await Promise.all([supabase.auth.getClaims(), getCurrentProject()]);
  const userId = claims?.claims?.sub as string;
  const editable = canEdit(project.role);
  const columns =
    "id, text, media, status, created_at, scheduled_at, approval_status, approval_comment, media_removed_at, post_targets(id, status, error, social_accounts(title))";
  const [{ data: accounts }, { data: drafts }, { data: scheduled }, { data: posts }] = await Promise.all([
    supabase.from("social_accounts").select("id, title, platform, meta_blocked_at").eq("project_id", project.id).eq("is_active", true).order("created_at"),
    supabase
      .from("posts")
      .select(columns)
      .eq("project_id", project.id)
      .eq("status", "draft")
      .order("updated_at", { ascending: false })
      .returns<PostRow[]>(),
    supabase
      .from("posts")
      .select(columns)
      .eq("project_id", project.id)
      .eq("status", "scheduled")
      .order("scheduled_at", { ascending: true })
      .returns<PostRow[]>(),
    supabase
      .from("posts")
      .select(columns)
      .eq("project_id", project.id)
      .not("status", "in", "(scheduled,draft)")
      .order("created_at", { ascending: false })
      .limit(shown)
      .returns<PostRow[]>(),
  ]);

  return (
    <div className="space-y-8">
      {!editable ? (
        <div className="card p-4 text-sm text-muted">У вас роль «Наблюдатель» в этом проекте: можно смотреть посты и календарь, но не менять их.</div>
      ) : accounts?.length ? (
        <div id="composer" className="scroll-mt-4">
          <Composer accounts={accounts} userId={userId} project={project} />
        </div>
      ) : (
        <div className="card p-6 text-sm">
          Сначала подключите хотя бы один канал. <Link href="/app/accounts" className="link">Перейти в «Аккаунты»</Link>
        </div>
      )}

      {drafts?.length ? (
        <section className="space-y-3">
          <h2 className="font-semibold">Черновики</h2>
          <ul className="card divide-y divide-border">
            {drafts.map((d) => (
              <li key={d.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 p-4">
                <div className="min-w-0 flex-1">
                  {d.text ? <PostText text={d.text} className="line-clamp-2 text-sm" /> : <p className="text-sm text-muted">Без текста</p>}
                  <p className="mt-1 text-xs text-muted">
                    {[mediaSummary(d.media ?? []), d.post_targets.map((t) => t.social_accounts?.title).filter(Boolean).join(", ")]
                      .filter(Boolean)
                      .join(" · ") || "Аккаунты не выбраны"}
                  </p>
                </div>
                {editable && <div className="flex gap-3 text-sm">
                  <Link href={`/app/posts/${d.id}`} className="font-medium text-accent hover:underline">Открыть</Link>
                  <form action={deleteUnpublished}>
                    <input type="hidden" name="id" value={d.id} />
                    <SubmitButton pendingText="Удаляем…" className="text-muted hover:text-danger disabled:opacity-60">Удалить</SubmitButton>
                  </form>
                </div>}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {scheduled?.length ? (
        <section className="space-y-3">
          <h2 className="font-semibold">Запланировано</h2>
          <ScheduledList
            editable={editable}
            posts={scheduled.map((p) => ({
              id: p.id,
              text: toPlainText(p.text),
              scheduled_at: p.scheduled_at!,
              mediaSummary: mediaSummary(p.media ?? []),
              accounts: p.post_targets.map((t) => t.social_accounts?.title ?? "Удалённый аккаунт"),
              approval: p.approval_status,
              approvalComment: p.approval_comment,
            }))}
          />
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="font-semibold">История</h2>
        {posts?.length ? (
          posts.map((post) => {
            const status = postStatus[post.status] ?? postStatus.draft;
            // Без файлов повтор ушёл бы одним текстом — такой пост не повторяем.
            const filesGone = !!post.media_removed_at && post.media?.length > 0;
            return (
              <article key={post.id} className="card p-4">
                <div className="flex items-center gap-3 text-sm">
                  <span className={`font-medium ${status.className}`}>{status.label}</span>
                  <span className="text-muted"><LocalTime iso={post.scheduled_at ?? post.created_at} /></span>
                  {editable && post.status !== "publishing" && (
                    <div className="ml-auto flex items-center gap-4">
                      {(post.status === "failed" || post.status === "partial") && !filesGone && (
                        <ActionForm action={retryPost} className="flex flex-wrap items-center justify-end gap-x-2">
                          <input type="hidden" name="id" value={post.id} />
                          <SubmitButton pendingText="Повторяем…" className="text-sm font-medium text-accent hover:underline disabled:opacity-60">Повторить</SubmitButton>
                        </ActionForm>
                      )}
                      <form action={deleteFromHistory}>
                        <input type="hidden" name="id" value={post.id} />
                        <SubmitButton
                          pendingText="Удаляем…"
                          confirmText="Удалить пост из истории «Тиража»? В соцсетях он останется."
                          className="text-sm text-muted hover:text-danger disabled:opacity-60"
                        >
                          Удалить из истории
                        </SubmitButton>
                      </form>
                    </div>
                  )}
                </div>
                {post.status === "publishing" && <div className="flow-bar mt-3" aria-hidden />}
                {post.media?.length > 0 && (
                  <p className="mt-2 text-xs text-muted">
                    {mediaSummary(post.media)}
                    {filesGone && " · файлы удалены через 7 дней после публикации"}
                  </p>
                )}
                {post.text && <PostText text={post.text} className="mt-2 line-clamp-3 text-sm" />}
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
        {posts?.length === shown && shown < HISTORY_MAX && (
          <Link href={`/app?history=${shown + HISTORY_PAGE}`} scroll={false} className="btn-secondary w-full justify-center">
            Показать ещё
          </Link>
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
