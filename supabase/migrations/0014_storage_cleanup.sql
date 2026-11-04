-- Тираж: автоочистка хранилища (на Supabase Free всего 1 ГБ).

-- Когда файлы поста удалены автоочисткой. Сам список media остаётся — для истории («📷 2, файлы удалены»).
alter table public.posts add column media_removed_at timestamptz;

-- Отмечает посты, у которых пора удалить файлы: прошли публикацию больше days дней назад.
-- Сами файлы потом удаляет media_cleanup_candidates как больше никем не используемые.
create or replace function public.expire_post_media(days integer) returns integer
language sql security definer set search_path = '' as $$
  with expired as (
    update public.posts set media_removed_at = now()
    where status in ('published', 'partial', 'failed')
      and media_removed_at is null
      and media <> '[]'::jsonb
      and coalesce(publish_started_at, scheduled_at, created_at) < now() - make_interval(days => days)
    returning 1
  )
  select count(*)::integer from expired;
$$;

-- Файлы, которые можно удалить:
--   ig-tmp/* старше часа — временные копии для Instagram/Threads;
--   остальные старше суток, на которые не ссылается ни пост (с неудалёнными файлами), ни логотип проекта.
create or replace function public.media_cleanup_candidates() returns setof text
language sql stable security definer set search_path = '' as $$
  with refs as (
    select m ->> 'path' as p from public.posts, jsonb_array_elements(media) m where media_removed_at is null
    union
    select m ->> 'cover' from public.posts, jsonb_array_elements(media) m where media_removed_at is null and m ? 'cover'
    union
    select logo_path from public.projects where logo_path is not null
  )
  select o.name
  from storage.objects o
  where o.bucket_id = 'media'
    and (
      (o.name like 'ig-tmp/%' and o.created_at < now() - interval '1 hour')
      or (o.name not like 'ig-tmp/%' and o.created_at < now() - interval '1 day'
          and not exists (select 1 from refs where refs.p = o.name))
    )
  limit 1000;
$$;

-- Только для сервера (секретный ключ).
revoke all on function public.expire_post_media(integer) from public, anon, authenticated;
revoke all on function public.media_cleanup_candidates() from public, anon, authenticated;
grant execute on function public.expire_post_media(integer) to service_role;
grant execute on function public.media_cleanup_candidates() to service_role;
