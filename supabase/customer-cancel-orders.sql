-- Allow customers to cancel their own orders until preparation begins.
-- Run in Supabase SQL Editor after orders.sql.

grant update (status) on public.orders to authenticated;

drop policy if exists "Customers can cancel their own orders before dispatch" on public.orders;
drop policy if exists "Customers can cancel their own orders before preparation" on public.orders;
create policy "Customers can cancel their own orders before preparation" on public.orders
  for update to authenticated
  using (
    user_id = (select auth.uid())
    and status in ('pending', 'confirmed')
  )
  with check (
    user_id = (select auth.uid())
    and status = 'cancelled'
  );
