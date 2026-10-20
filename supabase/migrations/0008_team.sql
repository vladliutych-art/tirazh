-- Тираж: команда проекта (владелец, редактор, наблюдатель) и приглашения.
-- Доступ к данным теперь определяется участием в проекте, а не автором записи.

create table public.project_members (
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'editor', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index project_members_user_idx on public.project_members (user_id);

insert into public.project_members (project_id, user_id, role)
select id, user_id, 'owner' from public.projects;

-- Одноразовые приглашения. Только сервер (секретный ключ): RLS без политик.
create table public.project_invites (
  token text primary key,
  project_id uuid not null references public.projects (id) on delete cascade,
  role text not null check (role in ('editor', 'viewer')),
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  used_by uuid references auth.users (id) on delete set null,
  used_at timestamptz
);
create index project_invites_project_idx on public.project_invites (project_id);

-- Роль текущего пользователя в проекте. Схема app_private не видна через API;
-- security definer нужен, чтобы политики не зацикливались на project_members.
create schema if not exists app_private;
grant usage on schema app_private to authenticated;

create or replace function app_private.project_role(pid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select m.role from public.project_members m
  where m.project_id = pid and m.user_id = (select auth.uid());
$$;

create or replace function app_private.can_edit(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app_private.project_role(pid) in ('owner', 'editor'), false);
$$;

create or replace function app_private.is_owner(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app_private.project_role(pid) = 'owner', false);
$$;

revoke all on function app_private.project_role(uuid), app_private.can_edit(uuid), app_private.is_owner(uuid) from public;
grant execute on function app_private.project_role(uuid), app_private.can_edit(uuid), app_private.is_owner(uuid) to authenticated;

-- Создатель проекта автоматически становится владельцем.
create or replace function app_private.add_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.project_members (project_id, user_id, role) values (new.id, new.user_id, 'owner');
  return new;
end;
$$;
create trigger projects_add_owner after insert on public.projects
  for each row execute function app_private.add_owner();

grant select on public.project_members to authenticated;
grant all on public.project_members, public.project_invites to service_role;
alter table public.project_members enable row level security;
alter table public.project_invites enable row level security;

create policy "members: see own projects' team" on public.project_members for select
  to authenticated using (app_private.project_role(project_id) is not null);

-- projects
drop policy "own projects: select" on public.projects;
drop policy "own projects: update" on public.projects;
drop policy "own projects: delete" on public.projects;
-- Создатель видит проект сразу (insert … returning идёт раньше, чем триггер добавит его в участники).
create policy "projects: members read" on public.projects for select
  to authenticated using ((select auth.uid()) = user_id or app_private.project_role(id) is not null);
create policy "projects: owner updates" on public.projects for update
  to authenticated using (app_private.is_owner(id)) with check (app_private.is_owner(id));
create policy "projects: owner deletes" on public.projects for delete
  to authenticated using (app_private.is_owner(id));

-- social_accounts: видят все участники, меняют и удаляют только владельцы.
drop policy "own accounts: select" on public.social_accounts;
drop policy "own accounts: update" on public.social_accounts;
drop policy "own accounts: delete" on public.social_accounts;
create policy "accounts: members read" on public.social_accounts for select
  to authenticated using (app_private.project_role(project_id) is not null);
create policy "accounts: owner moves" on public.social_accounts for update
  to authenticated using (app_private.is_owner(project_id)) with check (app_private.is_owner(project_id));
create policy "accounts: owner deletes" on public.social_accounts for delete
  to authenticated using (app_private.is_owner(project_id));

-- posts: читают все участники, пишут владелец и редакторы.
drop policy "own posts: select" on public.posts;
drop policy "own posts: insert" on public.posts;
drop policy "own posts: update" on public.posts;
drop policy "own posts: delete" on public.posts;
create policy "posts: members read" on public.posts for select
  to authenticated using (app_private.project_role(project_id) is not null);
create policy "posts: editors create" on public.posts for insert
  to authenticated with check ((select auth.uid()) = user_id and app_private.can_edit(project_id));
create policy "posts: editors update" on public.posts for update
  to authenticated using (app_private.can_edit(project_id)) with check (app_private.can_edit(project_id));
create policy "posts: editors delete" on public.posts for delete
  to authenticated using (app_private.can_edit(project_id));

-- post_targets: по проекту поста.
drop policy "own targets: select" on public.post_targets;
drop policy "own targets: insert" on public.post_targets;
drop policy "own targets: delete" on public.post_targets;
create policy "targets: members read" on public.post_targets for select
  to authenticated using (
    exists (select 1 from public.posts p where p.id = post_id and app_private.project_role(p.project_id) is not null)
  );
create policy "targets: editors create" on public.post_targets for insert
  to authenticated with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.posts p join public.social_accounts a on a.project_id = p.project_id
      where p.id = post_id and a.id = account_id and app_private.can_edit(p.project_id)
    )
  );
create policy "targets: editors delete" on public.post_targets for delete
  to authenticated using (
    exists (
      select 1 from public.posts p
      where p.id = post_id and p.status in ('draft', 'scheduled') and app_private.can_edit(p.project_id)
    )
  );

drop function if exists public.is_own_project(uuid);
