import { bannedUserIds } from "@/lib/admin";
import { publishPost } from "@/lib/publish";
import { createAdminClient } from "@/lib/supabase/admin";

// Публикует запланированные посты, время которых наступило.
// Вызывается по расписанию: локально — scripts/telegram-dev.mjs, на сервере — pg_cron.
export async function POST(request: Request) {
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response("forbidden", { status: 403 });
  }

  const db = createAdminClient();
  // Один запрос и «забирает» посты, и меняет статус: двойной публикации не будет.
  const { data: due, error } = await db
    .from("posts")
    .update({ status: "publishing" })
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
