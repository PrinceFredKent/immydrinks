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
- `VITE_WEB_PUSH_PUBLIC_KEY` (the public VAPID key; never put the private VAPID key in Pages)

In Supabase Auth URL configuration, set the deployed Pages URL as the Site URL and add it (and any custom domain) to the allowed redirect URLs. Google OAuth also needs the deployed `/signup` callback URL allowed.

Run SQL migrations in `supabase/` against the project before using the deployed app. Never add Supabase service-role keys to Pages environment variables; only the publishable key belongs in this browser app.

Apply `supabase/realtime-admin-notifications.sql` after `supabase/orders.sql` and `supabase/admin-orders.sql` to create secure per-admin notifications and publish orders for realtime updates. It does not backfill orders that already exist.

Apply `supabase/admin-order-management.sql` after `supabase/orders.sql` and `supabase/admin-orders.sql` to enable admin dismissal of cancelled orders and deletion of completed or cancelled orders. Deletion cascades to order items and notification history.

## Admin background order push

Background push is opt-in per admin browser/device from **Admin → Notifications → Enable push alerts**. It requires HTTPS and a browser that supports service worker push. On iPhone/iPad, install the site to the Home Screen and open it there before enabling push (iOS/iPadOS 16.4+). The OS controls notification sound settings; web push uses the device’s normal notification sound. Vibration is requested where the browser/OS supports it, but the web platform does not guarantee vibration or custom sounds on every device.

1. Generate a VAPID keypair with Node: `node scripts/generate-vapid-keys.mjs`. Keep the private key secret. Set the generated `publicKey` value as Cloudflare Pages `VITE_WEB_PUSH_PUBLIC_KEY` and the complete `vapidKeys` JSON as the Supabase Edge Function secret `IMMY_VAPID_KEYS`.
2. Create a long random webhook secret. In Supabase Edge Function Secrets, set `IMMY_VAPID_KEYS` to the generated JSON and `IMMY_PUSH_WEBHOOK_SECRET` to that random value.
3. In Supabase Database > Extensions, enable Vault and `pg_net`. Add these secrets in Vault (replace the placeholders and use the same random webhook secret from step 2):

   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co', 'immy_project_url');
   select vault.create_secret('<publishable-key>', 'immy_web_push_apikey');
   select vault.create_secret('<same-random-webhook-secret>', 'immy_web_push_webhook_secret');
   ```

4. Deploy the sender: `supabase functions deploy admin-order-push`.
5. Apply `supabase/admin-web-push.sql` after the admin notification and admin order SQL files. It creates per-admin subscription records with owner-only RLS and calls the sender when a new admin notification is inserted.
6. Rebuild/deploy the Pages app after setting `VITE_WEB_PUSH_PUBLIC_KEY`. Each admin must enable push on each device/browser from the notifications page.

The Edge Function uses VAPID Web Push and sends the notification to the service worker, so it can display while the app is closed. Notification payloads include only the order ID and a link to the admin order. Existing orders are not sent retroactively.

## Admin order email

Order email alerts use the Gmail API and go to each admin's Supabase Auth email address. In Google Cloud Console, create a project, enable the Gmail API, configure OAuth consent for your Google account, and create an OAuth client. For OAuth Playground setup, use a Web application client with `https://developers.google.com/oauthplayground` as an authorized redirect URI. In [OAuth Playground](https://developers.google.com/oauthplayground/), open settings, enable **Use your own OAuth credentials**, and enter the client ID and secret. Authorize the `https://www.googleapis.com/auth/gmail.send` scope and exchange the code for tokens. Keep the refresh token private.

Set these Supabase Edge Function secrets:

- `GMAIL_CLIENT_ID`
- `GMAIL_CLIENT_SECRET`
- `GMAIL_REFRESH_TOKEN`
- `GMAIL_FROM_EMAIL` (the Gmail address authorized above)
- `IMMY_SITE_URL` (the deployed app origin, without a trailing slash)
- `IMMY_EMAIL_WEBHOOK_SECRET` (a long random secret)

In Supabase Database > Extensions, enable Vault and `pg_net` if they are not already enabled. Add the webhook secret to Vault (the project URL and publishable key are shared with the push integration):

```sql
select vault.create_secret('<same-random-email-webhook-secret>', 'immy_order_email_webhook_secret');
```

Deploy the sender with `supabase functions deploy admin-order-email`, then apply `supabase/admin-order-email.sql` after `supabase/realtime-admin-notifications.sql`. Email alerts start for new orders after setup; existing orders are not sent retroactively. Google OAuth test-mode refresh tokens can expire, so publish/configure the OAuth consent app appropriately for ongoing use.

Apply `supabase/customer-cancel-orders-before-preparation.sql` to allow customer cancellation only while an order is Received or Confirmed. Cancellation is blocked once preparation begins.

## Checks

- `npm run lint`
- `npm run build`
