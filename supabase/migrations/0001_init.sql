-- Тираж: начальная схема. Выполнить в Supabase → SQL Editor.

-- Подключённые соцсети пользователя (канал Telegram, группа VK и т.д.).
create table public.social_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('telegram', 'vk')),
  external_id text not null,
  title text not null,
  username text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, platform, external_id)
);
create index social_accounts_user_idx on public.social_accounts (user_id);

-- Связь аккаунта сайта с аккаунтом Telegram (кто добавляет бота в каналы).
create table public.telegram_links (
  user_id uuid primary key references auth.users (id) on delete cascade,
  tg_user_id bigint not null unique,
  tg_username text,
  linked_at timestamptz not null default now()
);

-- Одноразовые коды для привязки Telegram через t.me/bot?start=CODE.
-- Доступ только с сервера (секретный ключ), политик для пользователей нет.
create table public.telegram_link_codes (
  code text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '30 minutes'
);

-- Публикация: один текст, который уходит в несколько аккаунтов.
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  text text not null default '',
  status text not null default 'draft'
    check (status in ('draft', 'scheduled', 'publishing', 'published', 'partial', 'failed')),
  scheduled_at timestamptz,
  created_at timestamptz not null default now()
);
create index posts_user_idx on public.posts (user_id, created_at desc);
create index posts_scheduled_idx on public.posts (scheduled_at) where status = 'scheduled';

-- Куда уходит публикация и чем закончилось по каждой соцсети.
create table public.post_targets (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  account_id uuid not null references public.social_accounts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'published', 'failed')),
  error text,
  external_post_id text,
  published_at timestamptz,
  unique (post_id, account_id)
);
create index post_targets_post_idx on public.post_targets (post_id);
create index post_targets_user_idx on public.post_targets (user_id);

-- Доступ к таблицам через Data API (новые таблицы по умолчанию закрыты).
grant select, delete, update on public.social_accounts to authenticated;
grant select on public.telegram_links to authenticated;
grant select, insert, update, delete on public.posts to authenticated;
grant select, insert on public.post_targets to authenticated;
grant all on public.social_accounts, public.telegram_links, public.telegram_link_codes,
  public.posts, public.post_targets to service_role;

alter table public.social_accounts enable row level security;
alter table public.telegram_links enable row level security;
alter table public.telegram_link_codes enable row level security;
alter table public.posts enable row level security;
alter table public.post_targets enable row level security;

create policy "own accounts: select" on public.social_accounts for select
  to authenticated using ((select auth.uid()) = user_id);
create policy "own accounts: update" on public.social_accounts for update
  to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "own accounts: delete" on public.social_accounts for delete
  to authenticated using ((select auth.uid()) = user_id);

create policy "own telegram link: select" on public.telegram_links for select
  to authenticated using ((select auth.uid()) = user_id);

create policy "own posts: select" on public.posts for select
  to authenticated using ((select auth.uid()) = user_id);
create policy "own posts: insert" on public.posts for insert
  to authenticated with check ((select auth.uid()) = user_id);
create policy "own posts: update" on public.posts for update
  to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "own posts: delete" on public.posts for delete
  to authenticated using ((select auth.uid()) = user_id);

create policy "own targets: select" on public.post_targets for select
  to authenticated using ((select auth.uid()) = user_id);
-- Цель можно создать только для своего поста и своего аккаунта.
create policy "own targets: insert" on public.post_targets for insert
  to authenticated with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.posts p
                where p.id = post_id and p.user_id = (select auth.uid()))
    and exists (select 1 from public.social_accounts a
                where a.id = account_id and a.user_id = (select auth.uid()))
  );
