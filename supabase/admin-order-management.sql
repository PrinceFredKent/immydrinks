-- Admin-only dismissal and deletion for historic orders.
-- Run after orders.sql and admin-orders.sql.

alter table public.orders
  add column if not exists dismissed_at timestamptz;

grant update (dismissed_at) on public.orders to authenticated;
grant delete on public.orders to authenticated;

drop policy if exists "Admins can dismiss orders" on public.orders;
create policy "Admins can dismiss orders" on public.orders
  for update to authenticated
  using (public.is_store_admin())
  with check (public.is_store_admin());

drop policy if exists "Admins can delete completed or cancelled orders" on public.orders;
create policy "Admins can delete completed or cancelled orders" on public.orders
  for delete to authenticated
  using (
    public.is_store_admin()
    and status in ('completed', 'cancelled')
  );
