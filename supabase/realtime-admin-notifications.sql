-- Persistent per-admin notifications for new orders, plus Realtime access.
-- Apply after orders.sql and admin-orders.sql. Existing orders are not backfilled.

create table if not exists public.admin_notifications (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  event_type text not null default 'new_order' check (event_type = 'new_order'),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint admin_notifications_admin_order_event_key unique (admin_user_id, order_id, event_type)
);

create index if not exists admin_notifications_user_created_idx
  on public.admin_notifications (admin_user_id, created_at desc);
create index if not exists admin_notifications_unread_idx
  on public.admin_notifications (admin_user_id, created_at desc)
  where read_at is null;

alter table public.admin_notifications enable row level security;
revoke all on public.admin_notifications from anon, authenticated;
grant select on public.admin_notifications to authenticated;
grant update (read_at) on public.admin_notifications to authenticated;

drop policy if exists "Admins can view their own order notifications" on public.admin_notifications;
create policy "Admins can view their own order notifications" on public.admin_notifications
  for select to authenticated
  using (
    admin_user_id = (select auth.uid())
    and coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
  );

drop policy if exists "Admins can mark their own order notifications read" on public.admin_notifications;
create policy "Admins can mark their own order notifications read" on public.admin_notifications
  for update to authenticated
  using (
    admin_user_id = (select auth.uid())
    and coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
  )
  with check (
    admin_user_id = (select auth.uid())
    and coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
  );

create or replace function public.create_admin_order_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.admin_notifications (admin_user_id, order_id, event_type)
  select users.id, new.id, 'new_order'
    from auth.users as users
   where users.raw_app_meta_data ->> 'role' = 'admin'
  on conflict (admin_user_id, order_id, event_type) do nothing;

  return new;
end;
$$;

revoke all on function public.create_admin_order_notifications() from public, anon, authenticated;
drop trigger if exists create_admin_order_notifications on public.orders;
create trigger create_admin_order_notifications
  after insert on public.orders
  for each row execute function public.create_admin_order_notifications();

do $$
declare
  table_name text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise exception 'Supabase Realtime publication "supabase_realtime" was not found.';
  end if;

  foreach table_name in array array['orders', 'admin_notifications'] loop
    if not exists (
      select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = table_name
    ) then
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    end if;
  end loop;
end;
$$;
