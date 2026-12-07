import { bannedUserIds } from "@/lib/admin";
import { publishPost, settlePostStatus } from "@/lib/publish";
import { isCronRequest } from "@/lib/secret";
import { createAdminClient } from "@/lib/supabase/admin";

// Видео в Instagram обрабатывается минутами — даём публикации до 5 минут.
export const maxDuration = 300;

// Пост «публикуется» дольше этого — значит, публикация прервалась (сбой, перезапуск сервера).
const STUCK_AFTER_MS = 10 * 60_000;

// Публикует запланированные посты, время которых наступило.
// Вызывается по расписанию: локально — scripts/telegram-dev.mjs, на сервере — pg_cron.
export async function POST(request: Request) {
  if (!isCronRequest(request)) {
    return new Response("forbidden", { status: 403 });
  }

  const db = createAdminClient();
  await recoverStuck(db);
  // Один запрос и «забирает» посты, и меняет статус: двойной публикации не будет.
  const { data: due, error } = await db
    .from("posts")
    .update({ status: "publishing", publish_started_at: new Date().toISOString() })
    .eq("status", "scheduled")
    .lte("scheduled_at", new Date().toISOString())
    // Без одобрения клиента (если согласование включено) пост не выходит.
    .or("approval_status.is.null,approval_status.eq.approved")
    .select("id, user_id");
  if (error) return Response.json({ error: error.message }, { status: 500 });

  const results: Record<string, string> = {};
  // Посты заблокированных пользователей не выходят — помечаем ошибкой.
  const banned = await bannedUserIds((due ?? []).map((p) => p.user_id));
  for (const post of due ?? []) {
    if (banned.has(post.user_id)) {
      await db.from("post_targets").update({ status: "failed", error: "Аккаунт заблокирован администратором." }).eq("post_id", post.id).neq("status", "published");
      await db.from("posts").update({ status: "failed" }).eq("id", post.id);
      results[post.id] = "blocked";
      continue;
    }
    try {
      results[post.id] = await publishPost(post.id);
    } catch (err) {
      console.error("scheduled publish failed", post.id, err);
      await db.from("posts").update({ status: "failed" }).eq("id", post.id);
      results[post.id] = "failed";
    }
  }
  return Response.json({ published: results });
}

// Прерванные публикации: недошедшие соцсети помечаем ошибкой, чтобы появилась кнопка «Повторить».
async function recoverStuck(db: ReturnType<typeof createAdminClient>) {
  const before = new Date(Date.now() - STUCK_AFTER_MS).toISOString();
  const { data: stuck } = await db
    .from("posts")
    .select("id")
    .eq("status", "publishing")
    .or(`publish_started_at.lt.${before},and(publish_started_at.is.null,updated_at.lt.${before})`);
  for (const post of stuck ?? []) {
    await db
      .from("post_targets")
      .update({ status: "failed", error: "Публикация прервалась — нажмите «Повторить»." })
      .eq("post_id", post.id)
      .eq("status", "pending");
    await settlePostStatus(post.id);
  }
}
