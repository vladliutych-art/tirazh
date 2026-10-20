# Тираж

Публикация во все соцсети из одного окна. Next.js 16 + Supabase.

## Первый запуск

1. **Supabase.** Зарегистрируйтесь на supabase.com и создайте проект (бесплатный тариф).
   - SQL Editor → вставить и выполнить `supabase/migrations/0001_init.sql`.
   - Project Settings → API Keys: скопировать URL, publishable key и secret key в `.env.local`.
   - Authentication → URL Configuration: Site URL = `http://localhost:3000`, в Redirect URLs добавить `http://localhost:3000/auth/confirm`.
   - На время разработки можно выключить подтверждение email: Authentication → Sign In / Providers → Email → Confirm email. Бесплатный тариф отправляет всего несколько писем в час.
2. **Telegram-бот.** В @BotFather: `/newbot`, получить токен. Токен и имя бота (без @) — в `.env.local`.
   В `TELEGRAM_WEBHOOK_SECRET` впишите любую длинную случайную строку.
3. **Запуск** (в двух терминалах):
   ```bash
   npm run dev
   ```
   ```bash
   npm run telegram:dev
   ```
   Второй процесс забирает сообщения бота и передаёт их сайту — так бот работает без публичного адреса.
4. Откройте http://localhost:3000, зарегистрируйтесь, в «Аккаунтах» нажмите «Подключить Telegram» и добавьте бота админом в свой канал.

## Устройство

- `src/proxy.ts` — обновляет сессию и закрывает `/app` от гостей.
- `src/app/api/telegram/webhook` — вебхук бота: привязка Telegram, подключение каналов.
- `src/lib/publish.ts` — публикация поста во все выбранные аккаунты с результатом по каждому.
- `supabase/migrations` — схема базы с RLS: каждый видит только свои данные.
