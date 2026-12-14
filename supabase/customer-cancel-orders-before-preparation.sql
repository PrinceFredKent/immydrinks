-- Replace the old customer cancellation window: cancellation closes once preparation starts.
-- Safe to rerun; no order data is changed.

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
