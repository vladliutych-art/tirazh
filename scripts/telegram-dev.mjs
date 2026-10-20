// Локальная разработка без публичного адреса: забираем обновления бота
// через getUpdates и пересылаем их в локальный вебхук /api/telegram/webhook.
// Запуск: npm run telegram:dev (рядом с npm run dev).

process.loadEnvFile(".env.local");

const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
const webhook = "http://localhost:3000/api/telegram/webhook";
const api = (method, params = {}) =>
  fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  }).then((r) => r.json());

if (!token || !secret) {
  console.error("Заполните TELEGRAM_BOT_TOKEN и TELEGRAM_WEBHOOK_SECRET в .env.local");
  process.exit(1);
}

// getUpdates не работает, пока у бота установлен вебхук.
await api("deleteWebhook");
const me = await api("getMe");
console.log(`Слушаю бота @${me.result?.username}. Ctrl+C — остановить.`);

// Раз в 30 секунд публикуем запланированные посты, время которых наступило.
const cronSecret = process.env.CRON_SECRET;
if (cronSecret) {
  setInterval(async () => {
    try {
      const r = await fetch("http://localhost:3000/api/cron/publish", {
        method: "POST",
        headers: { Authorization: `Bearer ${cronSecret}` },
      });
      const body = await r.json();
      const n = Object.keys(body.published ?? {}).length;
      if (n) console.log(`расписание: опубликовано постов — ${n}`);
    } catch (err) {
      console.error("расписание: сайт недоступен", err.message);
    }
  }, 30_000);
  // Статистика постов: сразу при запуске и потом раз в 15 минут.
  const tickStats = async () => {
    try {
      const r = await fetch("http://localhost:3000/api/cron/stats", {
        method: "POST",
        headers: { Authorization: `Bearer ${cronSecret}` },
      });
      const body = await r.json();
      console.log(`статистика: обновлено постов — ${body.updated ?? 0}${body.errors?.length ? `, ошибок — ${body.errors.length}` : ""}`);
    } catch (err) {
      console.error("статистика: сайт недоступен", err.message);
    }
  };
  setTimeout(tickStats, 5_000);
  setInterval(tickStats, 15 * 60_000);
} else {
  console.warn("CRON_SECRET не задан — запланированные посты публиковаться не будут.");
}

let offset = 0;
for (;;) {
  try {
    const res = await api("getUpdates", {
      offset,
      timeout: 30,
      allowed_updates: ["message", "my_chat_member"],
    });
    for (const update of res.result ?? []) {
      offset = update.update_id + 1;
      const r = await fetch(webhook, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": secret },
        body: JSON.stringify(update),
      });
      console.log(`update ${update.update_id} → ${r.status}`);
    }
  } catch (err) {
    console.error("Ошибка опроса, повтор через 3 с:", err.message);
    await new Promise((r) => setTimeout(r, 3000));
  }
}
