-- Тираж: закрываем обход сайта прямыми запросами к базе.

-- 1. Соцсети: через Data API можно менять только проект (перенос аккаунта).
--    Раньше была выдана правка всей строки, и владелец мог подменить external_id на чужой канал.
revoke update on public.social_accounts from authenticated;
grant update (project_id) on public.social_accounts to authenticated;

-- 2. Согласование: одобряет только клиент по ссылке (сервер с секретным ключом).
--    Пользователь с правом правки не может сам поставить «одобрено», изменить одобренный
--    пост, подделать комментарий клиента или запланировать пост мимо согласования.
create or replace function app_private.guard_post_approval() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  needs_approval boolean;
begin
  -- Сервер (секретный ключ) и прямое подключение к базе не проверяем.
  if coalesce(auth.jwt() ->> 'role', '') <> 'authenticated' then
    return new;
  end if;

  if new.approval_status = 'approved'
     and (tg_op = 'INSERT' or old.approval_status is distinct from 'approved') then
    raise exception 'Одобрить пост может только клиент по своей ссылке.' using errcode = '42501';
  end if;

  if tg_op = 'UPDATE' and new.approval_status = 'approved'
     and (new.text is distinct from old.text or new.texts is distinct from old.texts or new.media is distinct from old.media) then
    raise exception 'Пост изменён после одобрения — отправьте его на согласование заново.' using errcode = '42501';
  end if;

  if new.approval_comment is not null
     and (tg_op = 'INSERT' or new.approval_comment is distinct from old.approval_comment) then
    raise exception 'Комментарий оставляет только клиент.' using errcode = '42501';
  end if;
  if new.approval_at is not null
     and (tg_op = 'INSERT' or new.approval_at is distinct from old.approval_at) then
    raise exception 'Время согласования ставит только клиент.' using errcode = '42501';
  end if;

  -- В очередь проекта с согласованием пост попадает только через клиента.
  -- Проверяем при постановке в очередь, а не при каждой правке (перенос даты и т.п.).
  if new.status = 'scheduled' and new.approval_status is null
     and (tg_op = 'INSERT' or old.status is distinct from 'scheduled'
          or old.approval_status is not null or old.project_id is distinct from new.project_id) then
    select approval_required into needs_approval from public.projects where id = new.project_id;
    if needs_approval then
      raise exception 'В этом проекте пост сначала отправляется клиенту на согласование.' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function app_private.guard_post_approval() from public;

drop trigger if exists posts_guard_approval on public.posts;
create trigger posts_guard_approval
  before insert or update on public.posts
  for each row execute function app_private.guard_post_approval();
