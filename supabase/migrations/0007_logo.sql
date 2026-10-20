-- Тираж: логотип проекта для видеостудии (водяной знак на клипах).
alter table public.projects add column logo_path text;
-- { corner: 'tl'|'tr'|'bl'|'br', size: 0.08..0.4 (доля ширины кадра), opacity: 0.2..1 }
alter table public.projects add column logo_settings jsonb not null default '{"corner":"tr","size":0.18,"opacity":0.9}'::jsonb;

grant select (logo_path, logo_settings) on public.projects to authenticated;
grant update (logo_path, logo_settings) on public.projects to authenticated;
