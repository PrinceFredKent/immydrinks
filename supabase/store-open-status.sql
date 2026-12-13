alter table public.store_settings
  add column if not exists weekly_hours jsonb;
