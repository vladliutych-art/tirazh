-- Тираж: надёжность публикаций.

-- Почему аккаунт отключён. null — обычная причина (например, у бота забрали права в Telegram);
-- 'token' — токен Instagram/Threads не удалось продлить, нужно переподключить аккаунт.
alter table public.social_accounts add column inactive_reason text check (inactive_reason in ('token'));

-- Когда началась текущая публикация: по нему рассылка находит посты, застрявшие в «публикуется».
alter table public.posts add column publish_started_at timestamptz;
create index posts_publishing_idx on public.posts (publish_started_at) where status = 'publishing';
