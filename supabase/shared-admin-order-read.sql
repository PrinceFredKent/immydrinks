-- When any administrator opens an order, clear that order's new-order alert
-- for every administrator so the team shares one handled/unread state.

create or replace function public.mark_admin_order_notifications_read(target_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false) then
    raise exception 'Administrator access is required.' using errcode = '42501';
  end if;

  update public.admin_notifications
     set read_at = now()
   where order_id = target_order_id
     and read_at is null;
end;
$$;

revoke all on function public.mark_admin_order_notifications_read(uuid) from public, anon;
grant execute on function public.mark_admin_order_notifications_read(uuid) to authenticated;
