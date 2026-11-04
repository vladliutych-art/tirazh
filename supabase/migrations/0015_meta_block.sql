-- Тираж: заметка «Meta блокирует доступ» у аккаунтов Instagram/Threads.
-- Аккаунт не отключаем — только предупреждаем; когда Meta снимет блок, отметка очистится сама.
alter table public.social_accounts add column meta_blocked_at timestamptz;
alter table public.social_accounts add column meta_checked_at timestamptz;
