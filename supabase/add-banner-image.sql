-- Separate optional transparent artwork for the homepage banner.
alter table public.drinks
  add column if not exists banner_image_path text;
