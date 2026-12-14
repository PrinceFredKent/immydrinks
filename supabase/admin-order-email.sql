-- Sends a server-side email for each newly-created admin order notification.
-- Apply after realtime-admin-notifications.sql. Requires Vault and pg_net.

create or replace function public.send_admin_order_email()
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
    from vault.decrypted_secrets where name = 'immy_order_email_webhook_secret' limit 1;

  if coalesce(project_url, '') = '' or coalesce(publishable_key, '') = '' or coalesce(webhook_secret, '') = '' then
    raise warning 'Admin order email is not configured in Supabase Vault; skipped notification %.', new.id;
    return new;
  end if;

  perform net.http_post(
    url := rtrim(project_url, '/') || '/functions/v1/admin-order-email',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', publishable_key,
      'x-immy-email-secret', webhook_secret
    ),
    body := jsonb_build_object(
      'record', jsonb_build_object(
        'id', new.id,
        'admin_user_id', new.admin_user_id,
        'order_id', new.order_id
      )
    )
  );
  return new;
end;
$$;

revoke all on function public.send_admin_order_email() from public, anon, authenticated;
drop trigger if exists send_admin_order_email on public.admin_notifications;
create trigger send_admin_order_email
  after insert on public.admin_notifications
  for each row execute function public.send_admin_order_email();
