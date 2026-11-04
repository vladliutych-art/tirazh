import "server-only";
import { MEDIA_BUCKET } from "@/lib/media";
import { createAdminClient } from "@/lib/supabase/admin";

// Файлы опубликованных постов храним неделю: этого хватает, чтобы повторить неудачную публикацию.
const KEEP_PUBLISHED_DAYS = 7;

// Освобождает место в хранилище. Вызывается рассылкой статистики (раз в 15 минут).
export async function cleanupStorage() {
  const db = createAdminClient();
  // 1. Отмечаем посты, чьи файлы больше не нужны.
  const { data: expired } = await db.rpc("expire_post_media", { days: KEEP_PUBLISHED_DAYS });
  // 2. Удаляем файлы, на которые больше никто не ссылается (включая только что отмеченные).
  const { data: paths, error } = await db.rpc("media_cleanup_candidates");
  if (error) {
    console.error("storage cleanup: candidates", error.message);
    return { expiredPosts: expired ?? 0, removed: 0 };
  }
  const list = (paths ?? []) as string[];
  let removed = 0;
  for (let i = 0; i < list.length; i += 100) {
    const batch = list.slice(i, i + 100);
    const { error: removeError } = await db.storage.from(MEDIA_BUCKET).remove(batch);
    if (removeError) console.error("storage cleanup: remove", removeError.message);
    else removed += batch.length;
  }
  return { expiredPosts: expired ?? 0, removed };
}
