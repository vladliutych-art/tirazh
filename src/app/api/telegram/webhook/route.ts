import { secretMatches } from "@/lib/secret";
import { createAdminClient } from "@/lib/supabase/admin";
import { botCanPost, tg, type TgChat, type TgChatMember, type TgUser } from "@/lib/telegram";

// Вебхук бота. Telegram присылает сюда обновления: /start с кодом привязки,
// добавление бота в канал и пересланные из канала сообщения.

type Update = {
  message?: {
    chat: TgChat;
    from?: TgUser;
    text?: string;
    forward_origin?: { type: string; chat?: TgChat };
  };
  my_chat_member?: {
    chat: TgChat;
    from: TgUser;
    new_chat_member: TgChatMember;
  };
};

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

export async function POST(request: Request) {
  if (!secretMatches(request.headers.get("x-telegram-bot-api-secret-token"), process.env.TELEGRAM_WEBHOOK_SECRET)) {
    return new Response("forbidden", { status: 403 });
  }

  try {
    const update = (await request.json()) as Update;
    if (update.my_chat_member) await onBotMembershipChange(update.my_chat_member);
    else if (update.message?.chat.type === "private") await onPrivateMessage(update.message);
  } catch (err) {
    console.error("telegram webhook error", err);
  }
  // Всегда 200, иначе Telegram будет повторять одно и то же обновление.
  return Response.json({ ok: true });
}

async function onPrivateMessage(message: NonNullable<Update["message"]>) {
  const from = message.from;
  if (!from) return;
  const text = message.text?.trim() ?? "";

  if (text.startsWith("/start")) {
    const code = text.split(/\s+/)[1];
    if (code) return linkAccount(from, code);
    return say(from.id, `Привет! Я бот сервиса «Тираж». Чтобы подключить каналы, откройте раздел «Аккаунты» на сайте ${SITE_URL}/app/accounts и нажмите «Подключить Telegram».`);
  }

  const origin = message.forward_origin;
  if (origin?.type === "channel" && origin.chat) return connectForwardedChannel(from, origin.chat);

  return say(from.id, "Чтобы подключить канал, добавьте меня в него администратором с правом публикации. Или перешлите мне любое сообщение из канала.");
}

async function linkAccount(from: TgUser, code: string) {
  const db = createAdminClient();
  const { data: row } = await db
    .from("telegram_link_codes")
    .select("user_id, project_id, expires_at")
    .eq("code", code)
    .maybeSingle();

  if (!row || new Date(row.expires_at) < new Date()) {
    return say(from.id, "Ссылка устарела. Вернитесь на сайт и нажмите «Подключить Telegram» ещё раз.");
  }

  // Один Telegram-аккаунт привязан только к одному аккаунту сайта.
  await db.from("telegram_links").delete().eq("tg_user_id", from.id);
  await db.from("telegram_links").upsert({
    user_id: row.user_id,
    tg_user_id: from.id,
    tg_username: from.username ?? null,
    project_id: row.project_id ?? null,
    linked_at: new Date().toISOString(),
  });
  await db.from("telegram_link_codes").delete().eq("code", code);

  return say(
    from.id,
    "Готово, Telegram привязан к «Тиражу».\n\nТеперь добавьте меня администратором в канал или группу с правом «Публикация сообщений» — канал сам появится на сайте.\n\nЕсли я уже там, просто перешлите мне любое сообщение из канала.",
  );
}

async function onBotMembershipChange(change: NonNullable<Update["my_chat_member"]>) {
  const { chat, from, new_chat_member: member } = change;
  if (chat.type === "private") return;
  const db = createAdminClient();

  if (!botCanPost(chat, member)) {
    // Бота убрали или лишили прав: публиковать туда больше нельзя.
    await db
      .from("social_accounts")
      .update({ is_active: false })
      .eq("platform", "telegram")
      .eq("external_id", String(chat.id));
    return;
  }

  const userId = await findLinkedUser(from.id);
  if (!userId) {
    return say(from.id, `Я добавлен в «${chat.title ?? "чат"}», но ваш Telegram ещё не привязан к сайту. Откройте ${SITE_URL}/app/accounts и нажмите «Подключить Telegram».`);
  }
  await saveChannel(userId, chat);
  return say(from.id, `Канал «${chat.title ?? chat.id}» подключён к «Тиражу».`);
}

async function connectForwardedChannel(from: TgUser, chat: TgChat) {
  const userId = await findLinkedUser(from.id);
  if (!userId) {
    return say(from.id, `Сначала привяжите Telegram: ${SITE_URL}/app/accounts → «Подключить Telegram».`);
  }

  const me = await tg<TgUser>("getMe");
  const [botMember, userMember] = await Promise.all([
    tg<TgChatMember>("getChatMember", { chat_id: chat.id, user_id: me.id }).catch(() => null),
    tg<TgChatMember>("getChatMember", { chat_id: chat.id, user_id: from.id }).catch(() => null),
  ]);

  if (!userMember || !["creator", "administrator"].includes(userMember.status)) {
    return say(from.id, "Подключить канал может только его администратор.");
  }
  if (!botMember || !botCanPost(chat, botMember)) {
    return say(from.id, `Добавьте меня администратором в «${chat.title ?? "канал"}» с правом «Публикация сообщений», затем перешлите сообщение ещё раз.`);
  }

  await saveChannel(userId, chat);
  return say(from.id, `Канал «${chat.title ?? chat.id}» подключён к «Тиражу».`);
}

async function findLinkedUser(tgUserId: number): Promise<string | null> {
  const db = createAdminClient();
  const { data } = await db.from("telegram_links").select("user_id").eq("tg_user_id", tgUserId).maybeSingle();
  return data?.user_id ?? null;
}

// Канал попадает в проект, выбранный при привязке Telegram (или в первый проект).
async function targetProject(userId: string): Promise<string | null> {
  const db = createAdminClient();
  const { data: link } = await db.from("telegram_links").select("project_id").eq("user_id", userId).maybeSingle();
  if (link?.project_id) {
    const { data: own } = await db
      .from("project_members")
      .select("role")
      .eq("project_id", link.project_id)
      .eq("user_id", userId)
      .eq("role", "owner")
      .maybeSingle();
    if (own) return link.project_id;
  }
  const { data: first } = await db
    .from("projects")
    .select("id")
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return first?.id ?? null;
}

async function saveChannel(userId: string, chat: TgChat) {
  const db = createAdminClient();
  // Уже подключённый канал остаётся в своём проекте.
  const { data: existing } = await db
    .from("social_accounts")
    .select("project_id")
    .eq("user_id", userId)
    .eq("platform", "telegram")
    .eq("external_id", String(chat.id))
    .maybeSingle();
  const projectId = existing?.project_id ?? (await targetProject(userId));
  if (!projectId) throw new Error("У пользователя нет проектов");
  const { error } = await db.from("social_accounts").upsert(
    {
      user_id: userId,
      project_id: projectId,
      platform: "telegram",
      external_id: String(chat.id),
      title: chat.title ?? String(chat.id),
      username: chat.username ?? null,
      is_active: true,
    },
    { onConflict: "user_id,platform,external_id" },
  );
  if (error) throw error;
}

async function say(chatId: number, text: string) {
  await tg("sendMessage", { chat_id: chatId, text }).catch(() => {});
}
