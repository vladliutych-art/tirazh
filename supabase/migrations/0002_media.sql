-- Тираж: медиа в постах (фото и видео).

-- Файлы поста: [{ path, kind: 'photo'|'video', mime, size, width?, height?, duration? }]
alter table public.posts add column media jsonb not null default '[]'::jsonb;

-- Личное хранилище файлов: каждый пользователь пишет только в папку со своим id.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'media', 'media', false, 52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/quicktime', 'video/webm']
)
on conflict (id) do nothing;

create policy "media: upload own" on storage.objects for insert
  to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "media: read own" on storage.objects for select
  to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "media: delete own" on storage.objects for delete
  to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
