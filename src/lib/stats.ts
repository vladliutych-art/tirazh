import "server-only";
import { freshToken, instagramPostStats } from "@/lib/instagram";
import { channelMessageStats, type MessageStats } from "@/lib/mtproto";
import { freshThreadsToken, threadsPostStats } from "@/lib/threads";
import { getAccountToken } from "@/lib/secrets";
import { createAdminClient } from "@/lib/supabase/admin";
import { vk } from "@/lib/vk";

// Обновляет статистику постов, опубликованных за последние 30 дней.
const WINDOW_DAYS = 30;

type Target = {
  id: string;
  external_post_id: string | null;
  account_id: string;
  social_accounts: { platform: string; external_id: string } | null;
};

// Когда статистику проекта обновляли последний раз (по любому посту).
export async function lastStatsUpdate(projectId: string) {
  const { data } = await createAdminClient()
    .from("post_stats")
    .select("fetched_at, post_targets!inner(posts!inner(project_id))")
    .eq("post_targets.posts.project_id", projectId)
    .order("fetched_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? new Date(data.fetched_at) : null;
}

// Не запускаем новый общий сбор, пока не закончился предыдущий.
let running: Promise<{ updated: number; errors: string[] }> | null = null;

// Без projectId — по всем проектам (расписание), с projectId — только по одному (кнопка в аналитике).
export function collectStats(projectId?: string) {
  if (projectId) return collectStatsNow(projectId);
  running ??= collectStatsNow().finally(() => {
    running = null;
  });
  return running;
}

async function collectStatsNow(projectId?: string) {
  const db = createAdminClient();
  const since = new Date(Date.now() - WINDOW_DAYS * 86_400_000).toISOString();
  let query = db
    .from("post_targets")
    .select("id, external_post_id, account_id, social_accounts(platform, external_id), posts!inner(project_id)")
    .eq("status", "published")
    .gte("published_at", since)
    .not("external_post_id", "is", null);
  if (projectId) query = query.eq("posts.project_id", projectId);
  const { data } = await query.returns<Target[]>();

  // Группируем по аккаунту: один запрос к соцсети на канал.
  const byAccount = new Map<string, Target[]>();
  for (const t of data ?? []) byAccount.set(t.account_id, [...(byAccount.get(t.account_id) ?? []), t]);

  const rows: (MessageStats & { target_id: string; fetched_at: string })[] = [];
  const errors: string[] = [];
  const now = new Date().toISOString();

  for (const [accountId, targets] of byAccount) {
    const account = targets[0].social_accounts;
    if (!account) continue;
    try {
      if (account.platform === "telegram") {
        const stats = await channelMessageStats(account.external_id, targets.map((t) => Number(t.external_post_id)));
        for (const t of targets) {
          const s = stats.get(Number(t.external_post_id));
          if (s) rows.push({ target_id: t.id, ...s, fetched_at: now });
        }
      } else if (account.platform === "instagram" || account.platform === "threads") {
        // Instagram и Threads: метрики запрашиваются по каждой публикации отдельно.
        const saved = await getAccountToken(accountId);
        if (!saved) continue;
        const isIg = account.platform === "instagram";
        const token = isIg ? await freshToken(accountId, saved) : await freshThreadsToken(accountId, saved);
        for (const t of targets) {
          const s = isIg ? await instagramPostStats(t.external_post_id!, token) : await threadsPostStats(t.external_post_id!, token);
          if (s) rows.push({ target_id: t.id, ...s, fetched_at: now });
        }
      }
      // VK: ключ сообщества не даёт читать стену (ошибка 27) — статистику не собираем.
      // vkPostStats пригодится, когда появится вход через VK ID с правами пользователя.
    } catch (err) {
      errors.push(`${account.platform} ${account.external_id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (rows.length) await db.from("post_stats").upsert(rows);
  return { updated: rows.length, errors };
}

export async function vkPostStats(accountId: string, groupId: string, postIds: number[]) {
  const token = await getAccountToken(accountId);
  const out = new Map<number, MessageStats>();
  if (!token) return out;
  for (let i = 0; i < postIds.length; i += 100) {
    const posts = await vk<{ items?: VkPost[] } | VkPost[]>("wall.getById", token, {
      posts: postIds.slice(i, i + 100).map((id) => `-${groupId}_${id}`).join(","),
    });
    for (const p of Array.isArray(posts) ? posts : posts.items ?? []) {
      out.set(p.id, {
        views: p.views?.count ?? 0,
        reactions: p.likes?.count ?? 0,
        forwards: p.reposts?.count ?? 0,
        comments: p.comments?.count ?? 0,
      });
    }
  }
  return out;
}

type VkPost = {
  id: number;
  views?: { count: number };
  likes?: { count: number };
  reposts?: { count: number };
  comments?: { count: number };
};
