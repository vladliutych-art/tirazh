-- Тираж: свой текст поста для отдельных соцсетей, например {"vk": "..."}.
alter table public.posts add column texts jsonb not null default '{}'::jsonb;
