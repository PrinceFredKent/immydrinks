-- Enable cross-customer order access for users explicitly assigned the
-- trusted app_metadata role "admin". Run after orders.sql.
-- Set the role for the owner's Auth user in Supabase Dashboard; never use
-- user_metadata for authorization because customers can edit that themselves.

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

drop policy if exists "Admins can view all orders" on public.orders;
create policy "Admins can view all orders" on public.orders
  for select to authenticated
  using (public.is_store_admin());

drop policy if exists "Admins can update order status" on public.orders;
create policy "Admins can update order status" on public.orders
  for update to authenticated
  using (public.is_store_admin())
  with check (public.is_store_admin());

drop policy if exists "Admins can view all order items" on public.order_items;
create policy "Admins can view all order items" on public.order_items
  for select to authenticated
  using (public.is_store_admin());

grant update (status) on public.orders to authenticated;
