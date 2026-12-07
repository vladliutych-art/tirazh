# Тираж

**Post to every social network from one window.** Write a post once and publish it to Telegram, Instagram, Threads and VK — now or on schedule, with a separate text per network. Includes an in-browser video studio (cutting, 9:16, burned-in subtitles with on-device speech recognition), a content calendar, client approval by link for SMM agencies, team roles and post analytics. Built with Next.js 16, React 19 and Supabase.

<p align="center">
  <img src="docs/landing.png" alt="Главная страница «Тиража»">
</p>

## Что это и для кого

Сервис для SMM-специалистов, маркетологов и блогеров, которые ведут несколько площадок сразу. Вместо четырёх вкладок и копипасты — один редактор: пост уходит во все выбранные соцсети, а по каждой виден свой результат. Если что-то не дошло, его можно повторить одной кнопкой, и опубликованное повторно не уйдёт.

## Возможности

- **Публикация.** Telegram-каналы (через своего бота), Instagram, Threads и группы VK. Фото, видео и альбомы, форматирование и отдельный текст для каждой соцсети. Публикация сразу или по расписанию, черновики, повтор неудачных отправок.
- **Видеостудия в браузере.** Нарезка нескольких клипов, кадрирование под 9:16, обложка, музыка и логотип. Субтитры распознаются моделью Whisper прямо на устройстве пользователя, в отдельном потоке. Видео `webm` на сервере перекодируется в MP4 (ffmpeg).
- **Календарь.** Контент-план по месяцам и неделям, на телефоне — список.
- **Проекты и согласование.** Отдельные проекты под клиентов. Клиент одобряет или возвращает пост по ссылке без регистрации. Пока пост не одобрен, он не выйдет — это проверяется и в коде, и триггером в базе.
- **Команда.** Роли «владелец», «редактор», «наблюдатель», приглашения по ссылке.
- **Аналитика.** Просмотры и реакции постов: Telegram (MTProto), Instagram и Threads. Обновляется по расписанию и вручную.
- **Админка.** Сводка, пользователи, блокировка, журнал ошибок публикаций.
- **Надёжность и безопасность.** RLS во всех таблицах, токены соцсетей зашифрованы (AES-256-GCM), секреты cron и вебхука сравниваются за постоянное время, зависшие публикации восстанавливаются, старые файлы постов чистятся автоматически.

## Стек

| Часть | Технологии |
|---|---|
| Приложение | Next.js 16 (App Router, Cache Components, server actions), React 19, TypeScript |
| Стили | Tailwind CSS 4, 3D-сцена главной на three.js |
| Данные | Supabase: Postgres с RLS, Auth, Storage |
| Соцсети | Telegram Bot API и MTProto (gramjs), Instagram Graph API, Threads API, VK API |
| Видео | transformers.js (Whisper) в Web Worker, ffmpeg на сервере, sharp |

## Запуск локально

Нужен Node.js 20+ и бесплатный проект Supabase.

```bash
npm install
cp .env.example .env.local   # заполнить, см. ниже
```

1. **Supabase.** В SQL Editor выполните миграции из `supabase/migrations` по порядку (`0001` … `0015`). В Authentication → URL Configuration укажите Site URL `http://localhost:3000` и добавьте в Redirect URLs `http://localhost:3000/auth/confirm`. На время разработки можно отключить подтверждение email: бесплатный тариф отправляет всего несколько писем в час.
2. **Telegram-бот.** Создайте бота в @BotFather, токен и имя бота (без @) впишите в `.env.local`.
3. **Запуск** — в двух терминалах:

   ```bash
   npm run dev            # сайт на http://localhost:3000
   npm run telegram:dev   # получает сообщения бота и раз в 30 с запускает публикацию по расписанию
   ```

   Второй процесс нужен, чтобы бот работал без публичного адреса.
4. Откройте http://localhost:3000, зарегистрируйтесь, в «Аккаунтах» подключите Telegram и добавьте бота админом в свой канал.

```bash
npm run lint
npm run build
```

### Переменные окружения

Полный шаблон с пояснениями — в [`.env.example`](.env.example).

| Переменная | Зачем |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | адрес сайта (ссылки в письмах и сообщениях бота) |
| `NEXT_PUBLIC_SUPABASE_URL` | адрес проекта Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | публичный ключ Supabase |
| `SUPABASE_SECRET_KEY` | секретный ключ Supabase (только сервер) |
| `TELEGRAM_BOT_TOKEN` | токен бота от @BotFather |
| `TELEGRAM_BOT_USERNAME` | имя бота без @ |
| `TELEGRAM_WEBHOOK_SECRET` | секрет вебхука бота |
| `CRON_SECRET` | секрет для `/api/cron/*` (`Authorization: Bearer …`) |
| `ADMIN_EMAILS` | почты админов через запятую — им открыт `/admin` |
| `TOKEN_ENCRYPTION_KEY` | 32 байта в base64 — шифрование токенов соцсетей |
| `VK_API_URL` | адрес API ВКонтакте |
| `TELEGRAM_API_ID`, `TELEGRAM_API_HASH` | полный API Telegram (my.telegram.org) для статистики просмотров |

## Структура проекта

```
src/
  app/
    page.tsx              главная (лендинг, тарифы)
    app/                  кабинет: посты, календарь, видеостудия, аналитика, аккаунты, проекты
    admin/                админка
    review/[token]/       согласование поста клиентом по ссылке
    invite/[token]/       приглашение в команду
    api/cron/             публикация по расписанию, сбор статистики
    api/telegram/webhook/ вебхук бота: привязка Telegram и каналов
  components/             интерфейс: редактор поста, календарь, видеостудия, 3D-сцена
  lib/                    публикация, клиенты соцсетей, шифрование, статистика, Supabase
  proxy.ts                сессия и закрытие кабинета от гостей
supabase/migrations/      схема базы, RLS, триггеры
scripts/telegram-dev.mjs  бот и расписание при локальной разработке
docs/                     скриншоты для README
```

---

© 2026 vladliutych-art. Все права защищены: код открыт для просмотра, лицензия на использование не предоставляется.
