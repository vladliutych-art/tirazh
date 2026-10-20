-- Тираж: Threads как площадка для публикации.
alter table public.social_accounts drop constraint social_accounts_platform_check;
alter table public.social_accounts add constraint social_accounts_platform_check
  check (platform in ('telegram', 'vk', 'instagram', 'threads'));
