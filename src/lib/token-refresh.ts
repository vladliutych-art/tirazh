import "server-only";
import { getAccountToken, saveAccountToken } from "@/lib/secrets";
import { createAdminClient } from "@/lib/supabase/admin";
import { tg } from "@/lib/telegram";

// Токены Instagram и Threads живут 60 дней. Продлеваем все, которым больше 30 дней,
// даже если в аккаунт давно ничего не публиковали. Вызывается рассылкой статистики (раз в 15 минут),
// но реально работает раз в месяц на аккаунт: после продления токен снова «молодой».
const REFRESH_AFTER_DAYS = 30;

const REFRESH_URL: Record<string, string> = {
  instagram: "https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token",
  threads: "https://graph.threads.net/refresh_access_token?grant_type=th_refresh_token",
};
const NAMES: Record<string, string> = { instagram: "Instagram", threads: "Threads" };

type Row = {
  account_id: string;
  social_accounts: { platform: string; title: string; project_id: string };
};

export async function refreshExpiringTokens() {
  const db = createAdminClient();
  const cutoff = new Date(Date.now() - REFRESH_AFTER_DAYS * 86_400_000).toISOString();
  const { data } = await db
    .from("account_secrets")
    .select("account_id, social_accounts!inner(platform, title, project_id)")
    .lt("updated_at", cutoff)
    .in("social_accounts.platform", Object.keys(REFRESH_URL))
    .eq("social_accounts.is_active", true)
    .returns<Row[]>();

  let refreshed = 0;
  const revoked: string[] = [];
  for (const row of data ?? []) {
    const { platform, title, project_id } = row.social_accounts;
    const token = await getAccountToken(row.account_id);
    if (!token) continue;
    let body: { access_token?: string; error?: unknown };
    try {
      const res = await fetch(`${REFRESH_URL[platform]}&access_token=${encodeURIComponent(token)}`, { cache: "no-store" });
      body = await res.json();
    } catch (err) {
      // Сеть или Meta недоступны — попробуем в следующий раз, аккаунт не трогаем.
      console.error("token refresh: network error", platform, err);
      continue;
    }
    if (body.access_token) {
      await saveAccountToken(row.account_id, body.access_token);
      refreshed++;
    } else if ((body.error as { code?: number } | undefined)?.code === 190) {
      // Токен недействителен (доступ отозван, сменили пароль, токен уже истёк) — нужен новый.
      // Остальные ошибки (лимиты, временный сбой, блокировка API) не отключают аккаунт: попробуем в следующий раз.
      await db.from("social_accounts").update({ is_active: false, inactive_reason: "token" }).eq("id", row.account_id);
      await notifyOwners(project_id, `⚠️ ${NAMES[platform]} ${title} отключился: не удалось продлить доступ. Подключите аккаунт заново, иначе посты туда не уйдут.`);
      revoked.push(`${platform} ${title}`);
    } else if (body.error) {
      console.error("token refresh: temporary error", platform, body.error);
    }
  }
  return { refreshed, revoked };
}

// Сообщение владельцам проекта через бота «Тиража» (тем, кто привязал Telegram).
async function notifyOwners(projectId: string, text: string) {
  const db = createAdminClient();
  const { data: owners } = await db.from("project_members").select("user_id").eq("project_id", projectId).eq("role", "owner");
  const { data: links } = await db
    .from("telegram_links")
    .select("tg_user_id")
    .in("user_id", (owners ?? []).map((o) => o.user_id));
  const message = `${text}\n\n${process.env.NEXT_PUBLIC_SITE_URL}/app/accounts`;
  await Promise.all((links ?? []).map((l) => tg("sendMessage", { chat_id: l.tg_user_id, text: message }).catch(() => {})));
}
