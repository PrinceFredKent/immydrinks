-- Browser push subscriptions for trusted admins. Apply after
-- realtime-admin-notifications.sql and admin-orders.sql.
-- Enable pg_net and Vault in Supabase Database > Extensions first.

create table if not exists public.admin_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint admin_push_subscriptions_user_endpoint_key unique (admin_user_id, endpoint)
);

create index if not exists admin_push_subscriptions_admin_idx
  on public.admin_push_subscriptions (admin_user_id);

alter table public.admin_push_subscriptions enable row level security;
revoke all on public.admin_push_subscriptions from anon, authenticated;
grant select, insert, delete on public.admin_push_subscriptions to authenticated;
grant update (admin_user_id, endpoint, p256dh, auth, updated_at) on public.admin_push_subscriptions to authenticated;

drop policy if exists "Admins can view their own push subscriptions" on public.admin_push_subscriptions;
create policy "Admins can view their own push subscriptions" on public.admin_push_subscriptions
  for select to authenticated
  using (admin_user_id = (select auth.uid()) and public.is_store_admin());

drop policy if exists "Admins can add their own push subscriptions" on public.admin_push_subscriptions;
create policy "Admins can add their own push subscriptions" on public.admin_push_subscriptions
  for insert to authenticated
  with check (admin_user_id = (select auth.uid()) and public.is_store_admin());

drop policy if exists "Admins can refresh their own push subscriptions" on public.admin_push_subscriptions;
create policy "Admins can refresh their own push subscriptions" on public.admin_push_subscriptions
  for update to authenticated
  using (admin_user_id = (select auth.uid()) and public.is_store_admin())
  with check (admin_user_id = (select auth.uid()) and public.is_store_admin());

drop policy if exists "Admins can remove their own push subscriptions" on public.admin_push_subscriptions;
create policy "Admins can remove their own push subscriptions" on public.admin_push_subscriptions
  for delete to authenticated
  using (admin_user_id = (select auth.uid()) and public.is_store_admin());

create or replace function public.send_admin_order_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  project_url text;
  publishable_key text;
  webhook_secret text;
begin
  select decrypted_secret into project_url
    from vault.decrypted_secrets where name = 'immy_project_url' limit 1;
  select decrypted_secret into publishable_key
    from vault.decrypted_secrets where name = 'immy_web_push_apikey' limit 1;
  select decrypted_secret into webhook_secret
    from vault.decrypted_secrets where name = 'immy_web_push_webhook_secret' limit 1;

  if coalesce(project_url, '') = '' or coalesce(publishable_key, '') = '' or coalesce(webhook_secret, '') = '' then
    raise warning 'Admin web push is not configured in Supabase Vault; skipped notification %.', new.id;
    return new;
  end if;

  perform net.http_post(
    url := rtrim(project_url, '/') || '/functions/v1/admin-order-push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', publishable_key,
      'x-immy-push-secret', webhook_secret
    ),
    body := jsonb_build_object(
      'record', jsonb_build_object(
        'id', new.id,
        'admin_user_id', new.admin_user_id,
        'order_id', new.order_id,
        'created_at', new.created_at
      )
    )
  );
  return new;
end;
$$;

revoke all on function public.send_admin_order_push() from public, anon, authenticated;
drop trigger if exists send_admin_order_push on public.admin_notifications;
create trigger send_admin_order_push
  after insert on public.admin_notifications
  for each row execute function public.send_admin_order_push();
