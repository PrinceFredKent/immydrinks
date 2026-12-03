-- Store each signed-in customer's shopping bag in Supabase.
-- Anonymous/guest carts stay on the current device until sign-in.

create table if not exists public.customer_carts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  updated_at timestamptz not null default now()
);

alter table public.customer_carts enable row level security;
revoke all on public.customer_carts from public, anon;
grant select, insert, update, delete on public.customer_carts to authenticated;

drop policy if exists "Customers can read their own cart" on public.customer_carts;
drop policy if exists "Customers can create their own cart" on public.customer_carts;
drop policy if exists "Customers can update their own cart" on public.customer_carts;
drop policy if exists "Customers can delete their own cart" on public.customer_carts;

create policy "Customers can read their own cart" on public.customer_carts
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Customers can create their own cart" on public.customer_carts
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Customers can update their own cart" on public.customer_carts
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "Customers can delete their own cart" on public.customer_carts
  for delete to authenticated using (user_id = (select auth.uid()));
