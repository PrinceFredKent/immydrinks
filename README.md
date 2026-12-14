# Immy Drinks

Drinks ordering app built with React, TypeScript, Vite, Tailwind CSS v4, and Supabase.

## Local development

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env.local` and set the Supabase project URL and publishable key.
3. Start the dev server with `npm run dev`.

## Cloudflare Pages

Connect the GitHub repository `PrinceFredKent/immydrinks` in Cloudflare Pages and configure:

- **Production branch:** `main`
- **Build command:** `npm run build`
- **Build output directory:** `dist`
- **Root directory:** `/`

Add these build environment variables in the Pages project settings:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

In Supabase Auth URL configuration, set the deployed Pages URL as the Site URL and add it (and any custom domain) to the allowed redirect URLs. Google OAuth also needs the deployed `/signup` callback URL allowed.

Run SQL migrations in `supabase/` against the project before using the deployed app. Never add Supabase service-role keys to Pages environment variables; only the publishable key belongs in this browser app.

Apply `supabase/realtime-admin-notifications.sql` after `supabase/orders.sql` and `supabase/admin-orders.sql` to create secure per-admin notifications and publish orders for realtime updates. It does not backfill orders that already exist.

Apply `supabase/customer-cancel-orders-before-preparation.sql` to allow customer cancellation only while an order is Received or Confirmed. Cancellation is blocked once preparation begins.

## Checks

- `npm run lint`
- `npm run build`
