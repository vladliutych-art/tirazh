import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { LocalTime } from "@/components/local-time";
import { textFor, toTelegramHtml, type PostTexts } from "@/lib/formatting";
import { MEDIA_BUCKET, type MediaItem } from "@/lib/media";
import { createAdminClient } from "@/lib/supabase/admin";
import { DecisionForm } from "./decision-form";

export const metadata: Metadata = {
  title: "Согласование публикаций — Тираж",
  robots: { index: false, follow: false },
};

type Row = {
  id: string;
  text: string;
  texts: PostTexts;
  media: MediaItem[];
  scheduled_at: string;
  approval_status: "pending" | "approved" | "changes";
  approval_comment: string | null;
  post_targets: { social_accounts: { title: string; platform: string } | null }[];
};

const ORDER = { pending: 0, changes: 1, approved: 2 } as const;

export default function ReviewPage({ params }: PageProps<"/review/[token]">) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
          <span className="text-lg font-bold tracking-tight">Тираж</span>
          <span className="text-sm text-muted">Согласование публикаций</span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8">
        <Suspense fallback={<p className="text-sm text-muted">Загрузка…</p>}>
          <Review params={params} />
        </Suspense>
      </main>
    </div>
  );
}

async function Review({ params }: Pick<PageProps<"/review/[token]">, "params">) {
  await connection();
  const { token } = await params;
  const db = createAdminClient();
  const { data: project } = await db.from("projects").select("id, name").eq("review_token", token).maybeSingle();

  if (!project) {
    return (
      <div className="card p-6 text-center">
        <p className="font-semibold">Ссылка не работает</p>
        <p className="mt-1 text-sm text-muted">Возможно, её перевыпустили. Попросите у вашего SMM-специалиста новую.</p>
      </div>
    );
  }

  const { data } = await db
    .from("posts")
    .select("id, text, texts, media, scheduled_at, approval_status, approval_comment, post_targets(social_accounts(title, platform))")
    .eq("project_id", project.id)
    .eq("status", "scheduled")
    .not("approval_status", "is", null)
    .order("scheduled_at", { ascending: true })
    .returns<Row[]>();
  const posts = (data ?? []).sort((a, b) => ORDER[a.approval_status] - ORDER[b.approval_status]);
  const waiting = posts.filter((p) => p.approval_status === "pending").length;

  // Превью файлов по временным ссылкам (хранилище закрытое).
  const paths = posts.flatMap((p) => p.media.map((m) => m.path));
  const { data: signed } = paths.length ? await db.storage.from(MEDIA_BUCKET).createSignedUrls(paths, 3600) : { data: [] };
  const urlOf = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{project.name}</h1>
        <p className="mt-1 text-sm text-muted">
          {waiting ? `Ждут вашего решения: ${waiting}` : posts.length ? "Новых постов на согласовании нет." : "Постов на согласовании пока нет."}
        </p>
      </div>

      {posts.map((post) => {
        const channels = post.post_targets.map((t) => t.social_accounts).filter((a): a is { title: string; platform: string } => !!a);
        // Показываем текст так, как он уйдёт в Telegram (если есть), иначе основной.
        const shown = textFor(channels.some((c) => c.platform === "telegram") ? "telegram" : "vk", post.text, post.texts);
        return (
          <article key={post.id} className={`card space-y-4 p-5 ${post.approval_status === "pending" ? "border-accent" : ""}`}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span className="font-semibold"><LocalTime iso={post.scheduled_at} options={{ weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }} /></span>
              <span className="text-muted">{channels.map((c) => `${c.title} (${({ vk: "VK", instagram: "Instagram", threads: "Threads" } as Record<string, string>)[c.platform] ?? "Telegram"})`).join(", ")}</span>
            </div>

            {post.media.length > 0 && (
              <div className={`grid gap-2 ${post.media.length > 1 ? "grid-cols-2" : ""}`}>
                {post.media.map((m) =>
                  m.kind === "video" ? (
                    <video key={m.path} src={urlOf.get(m.path) ?? undefined} controls playsInline className="max-h-96 w-full rounded-lg bg-black" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element -- временные ссылки хранилища
                    <img key={m.path} src={urlOf.get(m.path) ?? undefined} alt="" className="max-h-96 w-full rounded-lg object-cover" />
                  ),
                )}
              </div>
            )}

            {shown && (
              <div
                className="post-text whitespace-pre-line text-[15px] leading-relaxed"
                // toTelegramHtml экранирует весь пользовательский HTML и добавляет только свои теги.
                dangerouslySetInnerHTML={{ __html: toTelegramHtml(shown) }}
              />
            )}

            {post.approval_status === "changes" && post.approval_comment && (
              <p className="rounded-lg bg-background p-3 text-sm"><span className="text-muted">Ваш комментарий:</span> {post.approval_comment}</p>
            )}

            <div className="border-t border-border pt-4">
              <DecisionForm token={token} postId={post.id} status={post.approval_status} />
            </div>
          </article>
        );
      })}
    </div>
  );
}
