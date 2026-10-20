-- Тираж: проекты (клиенты/бренды) и согласование постов клиентом.

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  approval_required boolean not null default false,
  -- Секрет ссылки для клиента. Читается только сервером (см. column grants ниже).
  review_token text not null unique default encode(gen_random_bytes(18), 'hex'),
  created_at timestamptz not null default now()
);
create index projects_user_idx on public.projects (user_id, created_at);

alter table public.social_accounts add column project_id uuid references public.projects (id) on delete cascade;
alter table public.posts add column project_id uuid references public.projects (id) on delete cascade;
alter table public.telegram_link_codes add column project_id uuid references public.projects (id) on delete cascade;
alter table public.telegram_links add column project_id uuid references public.projects (id) on delete set null;

-- Согласование: null — не требуется; pending — ждёт клиента; approved; changes — клиент просит правки.
alter table public.posts add column approval_status text
  check (approval_status in ('pending', 'approved', 'changes'));
alter table public.posts add column approval_comment text;
alter table public.posts add column approval_at timestamptz;

-- Всем существующим пользователям — первый проект, туда же их каналы и посты.
insert into public.projects (user_id, name)
select distinct u.id, 'Мой проект' from auth.users u;

update public.social_accounts a set project_id = p.id from public.projects p where p.user_id = a.user_id;
update public.posts x set project_id = p.id from public.projects p where p.user_id = x.user_id;

alter table public.social_accounts alter column project_id set not null;
alter table public.posts alter column project_id set not null;
create index social_accounts_project_idx on public.social_accounts (project_id);
create index posts_project_idx on public.posts (project_id, created_at desc);

-- Доступ: пользователь видит свои проекты, но не секрет ссылки (его выдаёт сервер).
grant select (id, user_id, name, approval_required, created_at) on public.projects to authenticated;
grant insert (user_id, name, approval_required) on public.projects to authenticated;
grant update (name, approval_required) on public.projects to authenticated;
grant delete on public.projects to authenticated;
grant all on public.projects to service_role;
grant update (project_id) on public.social_accounts to authenticated;

alter table public.projects enable row level security;

create policy "own projects: select" on public.projects for select
  to authenticated using ((select auth.uid()) = user_id);
create policy "own projects: insert" on public.projects for insert
  to authenticated with check ((select auth.uid()) = user_id);
create policy "own projects: update" on public.projects for update
  to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "own projects: delete" on public.projects for delete
  to authenticated using ((select auth.uid()) = user_id);

-- Пост и аккаунт можно привязать только к своему проекту.
create or replace function public.is_own_project(pid uuid) returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from public.projects p where p.id = pid and p.user_id = (select auth.uid()));
$$;

drop policy "own posts: insert" on public.posts;
create policy "own posts: insert" on public.posts for insert
  to authenticated with check ((select auth.uid()) = user_id and public.is_own_project(project_id));
drop policy "own posts: update" on public.posts;
create policy "own posts: update" on public.posts for update
  to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and public.is_own_project(project_id));
drop policy "own accounts: update" on public.social_accounts;
create policy "own accounts: update" on public.social_accounts for update
  to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and public.is_own_project(project_id));

create index posts_scheduled_due_idx on public.posts (scheduled_at)
  where status = 'scheduled' and (approval_status is null or approval_status = 'approved');
