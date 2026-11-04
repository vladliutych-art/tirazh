import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Composer, type EditablePost } from "@/components/composer";
import { MEDIA_BUCKET, type MediaItem } from "@/lib/media";
import { canEdit, getRole } from "@/lib/projects";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Редактирование — Тираж" };
// Публикация с видео в Instagram может идти минутами — даём серверным действиям страницы до 5 минут.
export const maxDuration = 300;

export default function EditPostPage({ params }: PageProps<"/app/posts/[id]">) {
  return (
    <div className="space-y-6">
      <Link href="/app" className="text-sm text-muted hover:text-foreground">← Публикации</Link>
      <Suspense fallback={<p className="text-sm text-muted">Загрузка…</p>}>
        <EditPost params={params} />
      </Suspense>
    </div>
  );
}

async function EditPost({ params }: Pick<PageProps<"/app/posts/[id]">, "params">) {
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: claims }, { data: post }, { data: accounts }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase
      .from("posts")
      .select("id, project_id, text, texts, media, status, scheduled_at, approval_status, post_targets(account_id), projects(id, approval_required)")
      .eq("id", id)
      .in("status", ["draft", "scheduled"])
      .maybeSingle(),
    supabase.from("social_accounts").select("id, title, platform, project_id, meta_blocked_at").eq("is_active", true).order("created_at"),
  ]);
  if (!post) notFound();
  const role = await getRole(post.project_id);
  if (!role || !canEdit(role)) notFound();
  const project = post.projects as unknown as { id: string; approval_required: boolean };

  // Хранилище закрытое: для превью выдаём временные ссылки на час.
  const media = (post.media ?? []) as MediaItem[];
  const { data: signed } = media.length
    ? await createAdminClient().storage.from(MEDIA_BUCKET).createSignedUrls(media.map((m) => m.path), 3600)
    : { data: [] };

  const editable: EditablePost = {
    id: post.id,
    text: post.text,
    texts: (post.texts ?? {}) as EditablePost["texts"],
    scheduledAt: post.scheduled_at,
    approval: post.approval_status,
    accountIds: post.post_targets.map((t) => t.account_id),
    media: media.map((item, i) => ({
      id: item.path,
      previewUrl: signed?.[i]?.signedUrl ?? "",
      name: item.path.split("/").pop() ?? "file",
      status: "ready",
      item,
    })),
  };

  return (
    <>
      <h1 className="text-2xl font-bold">{post.status === "draft" ? "Черновик" : "Запланированный пост"}</h1>
      <Composer
        accounts={(accounts ?? []).filter((a) => a.project_id === post.project_id)}
        userId={claims?.claims?.sub as string}
        project={project}
        post={editable}
      />
    </>
  );
}
