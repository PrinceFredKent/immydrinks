-- Allow customers to cancel their own orders until the courier is on the way.
-- Run in Supabase SQL Editor after orders.sql.

grant update (status) on public.orders to authenticated;

drop policy if exists "Customers can cancel their own orders before dispatch" on public.orders;
create policy "Customers can cancel their own orders before dispatch" on public.orders
  for update to authenticated
  using (
    user_id = (select auth.uid())
    and status in ('pending', 'confirmed', 'preparing')
  )
  with check (
    user_id = (select auth.uid())
    and status = 'cancelled'
  );
