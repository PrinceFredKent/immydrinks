-- Replace temporary anonymous catalog/image/settings write access with the
-- trusted app_metadata.role = 'admin' role. Run after schema.sql,
-- store-settings.sql, and the order setup.

create or replace function public.is_store_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

revoke all on function public.is_store_admin() from public, anon;
grant execute on function public.is_store_admin() to authenticated;

-- Signed-in customers can read available items. Admins can also read hidden
-- items in the management page and are the only role allowed to change rows.
drop policy if exists "Temporary drink admin access" on public.drinks;
drop policy if exists "Anyone can view available drinks" on public.drinks;
drop policy if exists "Signed-in customers can view available drinks" on public.drinks;
drop policy if exists "Admins can view all drinks" on public.drinks;
drop policy if exists "Admins can insert drinks" on public.drinks;
drop policy if exists "Admins can update drinks" on public.drinks;
drop policy if exists "Admins can delete drinks" on public.drinks;

revoke insert, update, delete on public.drinks from anon, authenticated;
revoke all on public.drinks from anon;
grant select on public.drinks to authenticated;
grant insert, update, delete on public.drinks to authenticated;
revoke all on sequence public.drinks_id_seq from public, anon, authenticated;
grant usage, select on sequence public.drinks_id_seq to authenticated;

create policy "Admins can view all drinks" on public.drinks
  for select to authenticated using (public.is_store_admin());
create policy "Signed-in customers can view available drinks" on public.drinks
  for select to authenticated using (is_available = true);
create policy "Admins can insert drinks" on public.drinks
  for insert to authenticated with check (public.is_store_admin());
create policy "Admins can update drinks" on public.drinks
  for update to authenticated using (public.is_store_admin())
  with check (public.is_store_admin());
create policy "Admins can delete drinks" on public.drinks
  for delete to authenticated using (public.is_store_admin());

-- Drink images are private; signed-in users can view them and admins can
-- upload, replace, or delete them.
drop policy if exists "Temporary drink image management" on storage.objects;
drop policy if exists "Admins can manage drink images" on storage.objects;
drop policy if exists "Anyone can view drink images" on storage.objects;
drop policy if exists "Signed-in users can view drink images" on storage.objects;

update storage.buckets set public = false where id = 'drink-images';
create policy "Signed-in users can view drink images" on storage.objects
  for select to authenticated using (bucket_id = 'drink-images');
create policy "Admins can manage drink images" on storage.objects
  for all to authenticated
  using (bucket_id = 'drink-images' and public.is_store_admin())
  with check (bucket_id = 'drink-images' and public.is_store_admin());

-- Customers still need to see the business payment numbers, while editing
-- those numbers is restricted to admins.
drop policy if exists "Temporary store settings management" on public.store_settings;
drop policy if exists "Temporary anonymous store settings management" on public.store_settings;
drop policy if exists "Admins can update store settings" on public.store_settings;
drop policy if exists "Signed-in customers can view store payment details" on public.store_settings;
revoke insert, update, delete on public.store_settings from anon, authenticated;
revoke all on public.store_settings from anon;
grant select on public.store_settings to authenticated;
grant update on public.store_settings to authenticated;
create policy "Admins can update store settings" on public.store_settings
  for update to authenticated
  using (id = 1 and public.is_store_admin())
  with check (id = 1 and public.is_store_admin());
