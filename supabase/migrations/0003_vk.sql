-- Тираж: секреты подключённых аккаунтов (ключи VK и т.п.).
-- Только сервер (секретный ключ Supabase): RLS включён, политик для пользователей нет.
-- Сам токен дополнительно зашифрован приложением (AES-256-GCM).

create table public.account_secrets (
  account_id uuid primary key references public.social_accounts (id) on delete cascade,
  token_encrypted text not null,
  updated_at timestamptz not null default now()
);

grant all on public.account_secrets to service_role;
alter table public.account_secrets enable row level security;
