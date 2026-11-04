import "server-only";
import { getAccountToken } from "@/lib/secrets";
import { createAdminClient } from "@/lib/supabase/admin";

// Раз в час спрашиваем у Meta «кто я» для каждого аккаунта Instagram/Threads.
// Если Meta блокирует приложение («API access blocked»), ставим отметку — сайт покажет предупреждение.
// Аккаунт не отключаем: как только Meta снимет блок, отметка очистится при следующей проверке.
const CHECK_EVERY_MS = 60 * 60_000;

const ME_URL: Record<string, string> = {
  instagram: "https://graph.instagram.com/v26.0/me?fields=user_id",
  threads: "https://graph.threads.net/v1.0/me?fields=id",
};

export async function checkMetaAccess() {
  const db = createAdminClient();
  const before = new Date(Date.now() - CHECK_EVERY_MS).toISOString();
  const { data } = await db
    .from("social_accounts")
    .select("id, platform, meta_blocked_at")
    .in("platform", Object.keys(ME_URL))
    .eq("is_active", true)
    .or(`meta_checked_at.is.null,meta_checked_at.lt.${before}`);

  for (const account of data ?? []) {
    const token = await getAccountToken(account.id);
    if (!token) continue;
    let body: { error?: { code?: number; message?: string } };
    try {
      const res = await fetch(`${ME_URL[account.platform]}&access_token=${encodeURIComponent(token)}`, { cache: "no-store" });
      body = await res.json();
    } catch {
      continue; // сеть или Meta недоступны — проверим в следующий раз
    }
    const blocked = body.error?.code === 200 && /blocked/i.test(body.error.message ?? "");
    const now = new Date().toISOString();
    await db
      .from("social_accounts")
      .update({
        meta_checked_at: now,
        // Время первого замеченного блока сохраняем, пока блок не снят.
        meta_blocked_at: blocked ? (account.meta_blocked_at ?? now) : null,
      })
      .eq("id", account.id);
  }
}
