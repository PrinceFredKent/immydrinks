-- Require an authenticated Supabase session for all app data and drink images.
-- Run after schema.sql, store-settings.sql, and secure-admin-catalog.sql.

-- Available drinks can be read by signed-in customers; hidden drinks remain
-- visible to trusted admins through the existing admin policy.
drop policy if exists "Anyone can view available drinks" on public.drinks;
drop policy if exists "Signed-in customers can view available drinks" on public.drinks;
revoke all on public.drinks from anon;
grant select on public.drinks to authenticated;
create policy "Signed-in customers can view available drinks" on public.drinks
  for select to authenticated using (is_available = true);

-- Payment contact details are available only after sign-in.
drop policy if exists "Anyone can view store payment details" on public.store_settings;
drop policy if exists "Signed-in customers can view store payment details" on public.store_settings;
revoke all on public.store_settings from anon;
grant select on public.store_settings to authenticated;
create policy "Signed-in customers can view store payment details" on public.store_settings
  for select to authenticated using (id = 1);

-- Make drink images private and provide short-lived URLs only to signed-in users.
update storage.buckets set public = false where id = 'drink-images';
drop policy if exists "Anyone can view drink images" on storage.objects;
drop policy if exists "Signed-in users can view drink images" on storage.objects;
create policy "Signed-in users can view drink images" on storage.objects
  for select to authenticated using (bucket_id = 'drink-images');

-- Account carts are private to their owner (also defined in customer-carts.sql).
revoke all on public.customer_carts from anon;
grant select, insert, update, delete on public.customer_carts to authenticated;

