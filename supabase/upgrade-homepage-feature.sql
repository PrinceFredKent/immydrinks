-- Upgrade the existing catalog without inserting any drinks.
-- Removes only sample rows from the earlier starter SQL, if they exist.

delete from public.drinks
where (name, description, price_ugx, category) in (
  ('Passion Sunrise', 'Passion fruit · orange · lime', 8500, 'Fresh juices'),
  ('Strawberry Cloud', 'Strawberry · vanilla · oat milk', 11000, 'Smoothies'),
  ('Green Glow', 'Pineapple · spinach · ginger', 9500, 'Fresh juices'),
  ('Vanilla Cold Brew', 'Slow steeped · house vanilla', 10000, 'Coffee & tea'),
  ('Mango Lassi', 'Ripe mango · creamy yoghurt', 9000, 'Smoothies'),
  ('Hibiscus Fizz', 'Hibiscus · lemon · sparkling water', 7500, 'Coolers')
);

alter table public.drinks
  add column if not exists show_on_homepage boolean not null default false;

alter table public.drinks
  add column if not exists banner_image_path text;

alter table public.drinks
  drop constraint if exists drinks_category_check;

alter table public.drinks
  add constraint drinks_category_check
  check (category in (
    'Bongo',
    'Blended juices',
    'Smoothies',
    'Sodas',
    'Mineral water',
    'Energy drinks',
    'Desserts & cakes'
  ));
