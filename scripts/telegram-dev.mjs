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
