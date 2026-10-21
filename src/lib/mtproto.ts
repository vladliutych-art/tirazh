import "server-only";
import { Api, TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import { decrypt, encrypt } from "@/lib/secrets";
import { createAdminClient } from "@/lib/supabase/admin";

// Полный API Telegram (MTProto) от имени нашего бота: нужен ради просмотров постов,
// которых нет в Bot API. Сессию храним зашифрованной, чтобы не входить заново каждый раз.

const SESSION_KEY = "tg_bot_session";
let clientPromise: Promise<TelegramClient> | null = null;

async function loadSession() {
  const { data } = await createAdminClient().from("service_secrets").select("value_encrypted").eq("key", SESSION_KEY).maybeSingle();
  return data ? decrypt(data.value_encrypted) : "";
}

async function saveSession(value: string) {
  await createAdminClient()
    .from("service_secrets")
    .upsert({ key: SESSION_KEY, value_encrypted: encrypt(value), updated_at: new Date().toISOString() });
}

export function getMtprotoClient() {
  clientPromise ??= (async () => {
    const saved = await loadSession();
    const client = new TelegramClient(new StringSession(saved), Number(process.env.TELEGRAM_API_ID), process.env.TELEGRAM_API_HASH!, {
      connectionRetries: 3,
      useWSS: true, // порт 443 — проходит там, где обычные порты Telegram закрыты
    });
    client.setLogLevel("error" as never);
    await client.start({ botAuthToken: process.env.TELEGRAM_BOT_TOKEN! });
    const fresh = (client.session as StringSession).save();
    if (fresh !== saved) await saveSession(fresh);
    return client;
  })().catch((err) => {
    clientPromise = null;
    throw err;
  });
  return clientPromise;
}

const CALL_TIMEOUT_MS = 30_000;

// После сна компьютера или обрыва сети MTProto-соединение может «зависнуть» навсегда.
// Ограничиваем каждый вызов по времени и при зависании пересоздаём клиента.
async function withTimeout<T>(work: (client: TelegramClient) => Promise<T>): Promise<T> {
  const client = await Promise.race([
    getMtprotoClient(),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Telegram: нет соединения")), CALL_TIMEOUT_MS)),
  ]).catch((err) => {
    resetClient();
    throw err;
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work(client),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Telegram не ответил вовремя")), CALL_TIMEOUT_MS);
      }),
    ]);
  } catch (err) {
    resetClient();
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function resetClient() {
  const old = clientPromise;
  clientPromise = null;
  old?.then((c) => c.destroy()).catch(() => {});
}

export type MessageStats = { views: number; reactions: number; forwards: number; comments: number };

// Статистика сообщений канала по их id (до 100 за запрос).
export async function channelMessageStats(chatId: string, ids: number[]): Promise<Map<number, MessageStats>> {
  const channel = await withTimeout((client) => client.getEntity(BigInt(chatId) as never));
  const out = new Map<number, MessageStats>();
  for (let i = 0; i < ids.length; i += 100) {
    const res = (await withTimeout((client) =>
      client.invoke(new Api.channels.GetMessages({ channel, id: ids.slice(i, i + 100).map((id) => new Api.InputMessageID({ id })) })),
    )) as Api.messages.ChannelMessages;
    for (const m of res.messages) {
      if (!(m instanceof Api.Message)) continue;
      out.set(m.id, {
        views: m.views ?? 0,
        forwards: m.forwards ?? 0,
        reactions: (m.reactions?.results ?? []).reduce((n, r) => n + r.count, 0),
        comments: m.replies?.replies ?? 0,
      });
    }
  }
  return out;
}
