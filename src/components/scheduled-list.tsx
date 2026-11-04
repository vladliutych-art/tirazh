"use client";

import Link from "next/link";
import { deleteUnpublished, publishScheduledNow } from "@/app/app/actions";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";

export type ScheduledPost = {
  id: string;
  text: string;
  scheduled_at: string;
  mediaSummary: string;
  accounts: string[];
  approval: "pending" | "approved" | "changes" | null;
  approvalComment: string | null;
};

// Запланированные посты, сгруппированные по дням в часовом поясе пользователя.
export function ScheduledList({ posts, editable }: { posts: ScheduledPost[]; editable: boolean }) {
  const dayFormat = new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "long" });
  const timeFormat = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit" });

  const groups = new Map<string, ScheduledPost[]>();
  for (const post of posts) {
    const day = dayFormat.format(new Date(post.scheduled_at));
    groups.set(day, [...(groups.get(day) ?? []), post]);
  }

  return (
    <div className="space-y-4" suppressHydrationWarning>
      {[...groups].map(([day, items]) => (
        <div key={day}>
          <h3 className="mb-2 text-sm font-medium capitalize text-muted" suppressHydrationWarning>{day}</h3>
          <ul className="card divide-y divide-border">
            {items.map((post) => (
              <li key={post.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 p-4">
                <span className="w-12 shrink-0 font-semibold tabular-nums" suppressHydrationWarning>
                  {timeFormat.format(new Date(post.scheduled_at))}
                </span>
                <div className="min-w-0 flex-1">
                  {post.text && <p className="line-clamp-2 whitespace-pre-line text-sm">{post.text}</p>}
                  <p className="mt-1 text-xs text-muted">
                    {[post.mediaSummary, post.accounts.join(", ")].filter(Boolean).join(" · ")}
                  </p>
                  <ApprovalBadge post={post} />
                </div>
                {editable && <div className="flex gap-3 text-sm">
                  <Link href={`/app/posts/${post.id}`} className="font-medium hover:text-accent">Изменить</Link>
                  {(post.approval === null || post.approval === "approved") && (
                    <ActionForm action={publishScheduledNow} className="flex max-w-56 flex-wrap">
                      <input type="hidden" name="id" value={post.id} />
                      <SubmitButton pendingText="Публикуем…" className="font-medium text-accent hover:underline disabled:opacity-60">
                        Опубликовать сейчас
                      </SubmitButton>
                    </ActionForm>
                  )}
                  <form action={deleteUnpublished}>
                    <input type="hidden" name="id" value={post.id} />
                    <SubmitButton pendingText="Отменяем…" className="text-muted hover:text-danger disabled:opacity-60">
                      Отменить
                    </SubmitButton>
                  </form>
                </div>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function ApprovalBadge({ post }: { post: ScheduledPost }) {
  if (!post.approval) return null;
  if (post.approval === "approved") return <p className="mt-1 text-xs font-medium text-success">✓ Одобрено клиентом</p>;
  if (post.approval === "changes") {
    return (
      <p className="mt-1 text-xs font-medium text-danger">
        Клиент просит правки{post.approvalComment ? `: «${post.approvalComment}»` : ""}
      </p>
    );
  }
  const overdue = new Date(post.scheduled_at) < new Date();
  return (
    <p className={`mt-1 text-xs font-medium ${overdue ? "text-danger" : "text-accent"}`} suppressHydrationWarning>
      {overdue ? "Просрочено — клиент не согласовал, пост не вышел" : "⏳ На согласовании у клиента"}
    </p>
  );
}
