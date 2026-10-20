import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { explainTelegramError, tg } from "@/lib/telegram";

type Target = {
  id: string;
  status: string;
  account: { platform: string; external_id: string; is_active: boolean } | null;
};

// Публикует пост во все его соцсети и записывает результат по каждой.
// Повторный вызов отправляет только то, что ещё не опубликовано.
export async function publishPost(postId: string) {
  const db = createAdminClient();

  const { data: post } = await db.from("posts").select("id, text").eq("id", postId).single();
  if (!post) throw new Error("Пост не найден");

  await db.from("posts").update({ status: "publishing" }).eq("id", postId);

  const { data: targets } = await db
    .from("post_targets")
    .select("id, status, account:social_accounts(platform, external_id, is_active)")
    .eq("post_id", postId)
    .returns<Target[]>();

  for (const target of targets ?? []) {
    if (target.status === "published") continue;
    const result = await publishTo(target, post.text);
    await db.from("post_targets").update(result).eq("id", target.id);
  }

  const { data: after } = await db.from("post_targets").select("status").eq("post_id", postId);
  const statuses = (after ?? []).map((t) => t.status);
  const ok = statuses.filter((s) => s === "published").length;
  const status = ok === statuses.length ? "published" : ok === 0 ? "failed" : "partial";
  await db.from("posts").update({ status }).eq("id", postId);
  return status;
}

async function publishTo(target: Target, text: string) {
  const account = target.account;
  if (!account) return failed("Аккаунт удалён.");
  if (!account.is_active) return failed("Аккаунт отключён: проверьте права бота или переподключите его.");

  if (account.platform === "telegram") {
    try {
      const msg = await tg<{ message_id: number }>("sendMessage", {
        chat_id: account.external_id,
        text,
      });
      return {
        status: "published",
        error: null,
        external_post_id: String(msg.message_id),
        published_at: new Date().toISOString(),
      };
    } catch (err) {
      return failed(explainTelegramError(err));
    }
  }

  return failed(`Публикация в ${account.platform} пока не поддерживается.`);
}

function failed(error: string) {
  return { status: "failed", error };
}
