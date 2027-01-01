-- Limit customer cancellation to the first three minutes after order creation.
-- Run this in the Supabase SQL Editor for the live project.

grant update (status) on public.orders to authenticated;

drop policy if exists "Customers can cancel their own orders before dispatch" on public.orders;
drop policy if exists "Customers can cancel their own orders before preparation" on public.orders;
drop policy if exists "Customers can cancel their own orders within three minutes" on public.orders;

create policy "Customers can cancel their own orders within three minutes" on public.orders
  for update to authenticated
  using (
    user_id = (select auth.uid())
    and status in ('pending', 'confirmed')
    and created_at >= now() - interval '3 minutes'
  )
  with check (
    user_id = (select auth.uid())
    and status = 'cancelled'
  );
