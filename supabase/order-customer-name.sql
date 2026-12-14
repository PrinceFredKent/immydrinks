-- Add a stable customer name snapshot to each order for the admin UI.
-- Run this in the Supabase SQL Editor before deploying the app changes.

alter table public.orders
  add column if not exists customer_name text;

update public.orders as orders
   set customer_name = coalesce(
     nullif(btrim(users.raw_user_meta_data ->> 'username'), ''),
     nullif(btrim(users.raw_user_meta_data ->> 'full_name'), ''),
     nullif(btrim(users.raw_user_meta_data ->> 'name'), ''),
     nullif(btrim(users.raw_user_meta_data ->> 'display_name'), ''),
     nullif(split_part(coalesce(users.email, ''), '@', 1), ''),
     'Customer'
  )
  from auth.users as users
 where users.id = orders.user_id
   and nullif(btrim(orders.customer_name), '') is null;

update public.orders
   set customer_name = 'Customer'
 where nullif(btrim(customer_name), '') is null;

alter table public.orders
  alter column customer_name set default 'Customer',
  alter column customer_name set not null;

create or replace function public.set_order_customer_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_name text;
begin
  select coalesce(
      nullif(btrim(users.raw_user_meta_data ->> 'username'), ''),
      nullif(btrim(users.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(users.raw_user_meta_data ->> 'name'), ''),
      nullif(btrim(users.raw_user_meta_data ->> 'display_name'), ''),
      nullif(split_part(coalesce(users.email, ''), '@', 1), ''),
      'Customer'
    )
    into v_customer_name
    from auth.users as users
   where users.id = new.user_id;

  new.customer_name := coalesce(
    v_customer_name,
    nullif(btrim(new.customer_name), ''),
    'Customer'
  );
  return new;
end;
$$;

revoke all on function public.set_order_customer_name() from public, anon, authenticated;

drop trigger if exists set_order_customer_name on public.orders;
create trigger set_order_customer_name
  before insert on public.orders
  for each row execute function public.set_order_customer_name();
