-- Bottle / packaging options with per-option pricing (e.g. Plastic Bottle vs Glass Bottle).
-- Run this migration in the Supabase SQL Editor before saving drinks with packaging options.

alter table public.drinks
  add column if not exists packaging_options jsonb not null default '[]'::jsonb,
  add column if not exists size_images jsonb not null default '{}'::jsonb;

alter table public.drinks
  drop constraint if exists drinks_packaging_options_array_check;
alter table public.drinks
  add constraint drinks_packaging_options_array_check
  check (jsonb_typeof(packaging_options) = 'array');

alter table public.drinks
  drop constraint if exists drinks_size_images_object_check;
alter table public.drinks
  add constraint drinks_size_images_object_check
  check (jsonb_typeof(size_images) = 'object');

alter table public.order_items
  add column if not exists packaging text;

alter table public.order_items
  drop constraint if exists order_items_packaging_check;
alter table public.order_items
  add constraint order_items_packaging_check
  check (packaging is null or length(btrim(packaging)) between 1 and 80);

create or replace function public.place_order(
  p_items jsonb,
  p_payment_method text,
  p_delivery jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_order_id uuid;
  v_subtotal bigint;
  v_matched_items integer;
  v_expected_items integer;
  v_item record;
  v_phone text;
  v_neighborhood text;
  v_building text;
  v_floor text;
  v_room text;
begin
  if v_user_id is null then
    raise exception 'Sign in before placing an order.' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 100 then
    raise exception 'Your bag is empty or contains too many items.' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) as entries(item)
    where jsonb_typeof(item->'drink_id') <> 'number'
       or jsonb_typeof(item->'quantity') <> 'number'
       or coalesce(item->>'drink_id', '') !~ '^[0-9]{1,18}$'
       or case when coalesce(item->>'quantity', '') ~ '^[0-9]{1,2}$'
          then (item->>'quantity')::integer not between 1 and 99 else true end
       or (item ? 'size' and item->'size' <> 'null'::jsonb and item->>'size' not in ('standard', 'large'))
       or (item ? 'flavor' and item->'flavor' <> 'null'::jsonb and jsonb_typeof(item->'flavor') <> 'string')
       or length(btrim(coalesce(item->>'flavor', ''))) > 80
       or (item ? 'packaging' and item->'packaging' <> 'null'::jsonb and jsonb_typeof(item->'packaging') <> 'string')
       or length(btrim(coalesce(item->>'packaging', ''))) > 80
  ) then
    raise exception 'One or more bag items are invalid.' using errcode = '22023';
  end if;
  if p_payment_method is null or p_payment_method not in ('cash', 'mobile-money') then
    raise exception 'Choose a supported payment method.' using errcode = '22023';
  end if;

  v_phone := nullif(btrim(p_delivery->>'phone'), '');
  v_neighborhood := p_delivery->>'neighborhood';
  v_building := nullif(btrim(p_delivery->>'building'), '');
  v_floor := nullif(btrim(p_delivery->>'floor'), '');
  v_room := nullif(btrim(p_delivery->>'room'), '');
  if v_phone is null or length(v_phone) > 32
     or v_neighborhood is null or v_neighborhood not in ('Nasser Road', 'Nkrumah')
     or v_building is null or length(v_building) > 160
     or v_floor is null or length(v_floor) > 40
     or v_room is null or length(v_room) > 40 then
    raise exception 'Complete your delivery phone and address before placing the order.' using errcode = '22023';
  end if;

  select count(*)::integer,
         coalesce(sum((
           case
             when jsonb_array_length(d.packaging_options) > 0 then (
               select (opt->>'price_ugx')::bigint
               from jsonb_array_elements(d.packaging_options) as opt
               where lower(btrim(opt->>'name')) = lower(btrim(item->>'packaging'))
               limit 1
             )
             when d.has_sizes and item->>'size' = 'large' then d.large_price_ugx::bigint
             else d.price_ugx::bigint
           end
         ) * (item->>'quantity')::integer), 0)::bigint
    into v_matched_items, v_subtotal
    from jsonb_array_elements(p_items) as entries(item)
    join public.drinks d on d.id = (item->>'drink_id')::bigint
   where d.is_available = true
     and ((d.has_sizes and item->>'size' in ('standard', 'large'))
       or (not d.has_sizes and (not (item ? 'size') or item->'size' = 'null'::jsonb)))
     and ((cardinality(d.flavors) = 0 and (not (item ? 'flavor') or item->'flavor' = 'null'::jsonb))
       or (cardinality(d.flavors) > 0 and exists (select 1 from unnest(d.flavors) f where lower(btrim(f)) = lower(btrim(item->>'flavor')))))
     and ((jsonb_array_length(d.packaging_options) = 0 and (not (item ? 'packaging') or item->'packaging' = 'null'::jsonb))
       or (jsonb_array_length(d.packaging_options) > 0 and exists (
         select 1 from jsonb_array_elements(d.packaging_options) as opt
         where lower(btrim(opt->>'name')) = lower(btrim(item->>'packaging'))
       )));

  v_expected_items := jsonb_array_length(p_items);
  if v_matched_items <> v_expected_items then
    raise exception 'A drink, size, flavor, or bottle option in your bag is no longer available. Refresh checkout and try again.' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) as entries(item)
    join public.drinks d on d.id = (item->>'drink_id')::bigint
    where d.has_sizes and item->>'size' = 'large' and d.large_price_ugx is null
  ) then
    raise exception 'The Large size price hasn’t been set for a drink in your bag.' using errcode = '22023';
  end if;
  if p_payment_method = 'mobile-money' and v_subtotal < 5000 then
    raise exception 'Mobile Money is available for orders of UGX 5,000 or more.' using errcode = '22023';
  end if;

  insert into public.orders (
    user_id, payment_method, subtotal_ugx,
    delivery_phone, delivery_neighborhood, building_name, floor, room_number
  ) values (
    v_user_id, p_payment_method, v_subtotal,
    v_phone, v_neighborhood, v_building, v_floor, v_room
  ) returning id into v_order_id;

  for v_item in
    select d.id, d.name,
           case
             when jsonb_array_length(d.packaging_options) > 0 then (
               select (opt->>'price_ugx')::integer
               from jsonb_array_elements(d.packaging_options) as opt
               where lower(btrim(opt->>'name')) = lower(btrim(item->>'packaging'))
               limit 1
             )
             when d.has_sizes and item->>'size' = 'large' then d.large_price_ugx
             else d.price_ugx
           end as unit_price,
           case when d.has_sizes then item->>'size' else null end as size,
           case when cardinality(d.flavors) > 0 then (select f from unnest(d.flavors) f where lower(btrim(f)) = lower(btrim(item->>'flavor')) limit 1) else null end as flavor,
           case when jsonb_array_length(d.packaging_options) > 0 then (
             select opt->>'name' from jsonb_array_elements(d.packaging_options) as opt
             where lower(btrim(opt->>'name')) = lower(btrim(item->>'packaging')) limit 1
           ) else null end as packaging,
           (item->>'quantity')::integer as quantity
      from jsonb_array_elements(p_items) as entries(item)
      join public.drinks d on d.id = (item->>'drink_id')::bigint
     where d.is_available = true
       and ((d.has_sizes and item->>'size' in ('standard', 'large'))
         or (not d.has_sizes and (not (item ? 'size') or item->'size' = 'null'::jsonb)))
       and ((cardinality(d.flavors) = 0 and (not (item ? 'flavor') or item->'flavor' = 'null'::jsonb))
         or (cardinality(d.flavors) > 0 and exists (select 1 from unnest(d.flavors) f where lower(btrim(f)) = lower(btrim(item->>'flavor')))))
       and ((jsonb_array_length(d.packaging_options) = 0 and (not (item ? 'packaging') or item->'packaging' = 'null'::jsonb))
         or (jsonb_array_length(d.packaging_options) > 0 and exists (
           select 1 from jsonb_array_elements(d.packaging_options) as opt
           where lower(btrim(opt->>'name')) = lower(btrim(item->>'packaging'))
         )))
  loop
    insert into public.order_items (order_id, drink_id, drink_name, unit_price_ugx, quantity, size, flavor, packaging)
    values (v_order_id, v_item.id, v_item.name, v_item.unit_price, v_item.quantity, v_item.size, v_item.flavor, v_item.packaging);
  end loop;
  return v_order_id;
end;
$$;

revoke all on function public.place_order(jsonb, text, jsonb) from public, anon;
grant execute on function public.place_order(jsonb, text, jsonb) to authenticated;
