-- Store settings shown to customers, including public payment contact numbers.
-- Reads require a signed-in account; only a trusted store admin can update them.

create table if not exists public.store_settings (
  id integer primary key check (id = 1),
  mtn_mobile_money text not null default '',
  airtel_money text not null default '',
  updated_at timestamptz not null default now()
);

insert into public.store_settings (id)
values (1)
on conflict (id) do nothing;

alter table public.store_settings enable row level security;
revoke insert, update, delete on public.store_settings from anon, authenticated;
revoke all on public.store_settings from anon;
grant select on public.store_settings to authenticated;
grant update on public.store_settings to authenticated;

drop policy if exists "Anyone can view store payment details" on public.store_settings;
drop policy if exists "Signed-in customers can view store payment details" on public.store_settings;
drop policy if exists "Admins can update store settings" on public.store_settings;
drop policy if exists "Temporary store settings management" on public.store_settings;

create policy "Signed-in customers can view store payment details" on public.store_settings
  for select to authenticated using (id = 1);

create policy "Admins can update store settings" on public.store_settings
  for update to authenticated
  using (id = 1 and public.is_store_admin())
  with check (id = 1 and public.is_store_admin());
