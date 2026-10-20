-- Тираж: статистика опубликованных постов (просмотры, реакции, пересылки, комментарии).

create table public.post_stats (
  target_id uuid primary key references public.post_targets (id) on delete cascade,
  views integer not null default 0,
  reactions integer not null default 0,
  forwards integer not null default 0,
  comments integer not null default 0,
  fetched_at timestamptz not null default now()
);

grant select on public.post_stats to authenticated;
grant all on public.post_stats to service_role;
alter table public.post_stats enable row level security;
create policy "stats: members read" on public.post_stats for select
  to authenticated using (
    exists (
      select 1 from public.post_targets t join public.posts p on p.id = t.post_id
      where t.id = target_id and app_private.project_role(p.project_id) is not null
    )
  );

-- Служебные секреты сервиса (например, сессия Telegram MTProto). Только сервер.
create table public.service_secrets (
  key text primary key,
  value_encrypted text not null,
  updated_at timestamptz not null default now()
);
grant all on public.service_secrets to service_role;
alter table public.service_secrets enable row level security;
