-- Тираж: редактирование черновиков и запланированных постов.
-- При сохранении список аккаунтов поста заменяется целиком, поэтому нужно удаление целей.

grant delete on public.post_targets to authenticated;

-- Удалять можно только цели своих ещё не опубликованных постов.
create policy "own targets: delete" on public.post_targets for delete
  to authenticated using (
    (select auth.uid()) = user_id
    and exists (select 1 from public.posts p
                where p.id = post_id and p.status in ('draft', 'scheduled'))
  );

alter table public.posts add column updated_at timestamptz not null default now();
