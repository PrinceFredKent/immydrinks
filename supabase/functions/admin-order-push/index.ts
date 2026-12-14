import { createClient } from 'npm:@supabase/supabase-js@2'
import * as webpush from 'jsr:@negrel/webpush@0.5.0'

type PushSubscriptionRow = {
  id: string
  endpoint: string
  p256dh: string
  auth: string
}

type WebhookPayload = {
  record?: {
    id?: string
    admin_user_id?: string
    order_id?: string
  }
}

function matchesSecret(candidate: string, expected: string): boolean {
  const left = new TextEncoder().encode(candidate)
  const right = new TextEncoder().encode(expected)
  if (left.length !== right.length) return false
  let difference = 0
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index]
  return difference === 0
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const expectedSecret = Deno.env.get('IMMY_PUSH_WEBHOOK_SECRET') ?? ''
  const providedSecret = request.headers.get('x-immy-push-secret') ?? ''
  if (!expectedSecret || !matchesSecret(providedSecret, expectedSecret)) {
    return new Response('Unauthorized', { status: 401 })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const exportedVapidKeys = Deno.env.get('IMMY_VAPID_KEYS')
  if (!supabaseUrl || !serviceRoleKey || !exportedVapidKeys) {
    console.error('Missing push sender configuration.')
    return Response.json({ error: 'Push sender is not configured.' }, { status: 500 })
  }

  let payload: WebhookPayload
  try {
    payload = await request.json()
  } catch {
    return Response.json({ error: 'Invalid JSON payload.' }, { status: 400 })
  }
  const record = payload.record
  if (!record?.id || !record.admin_user_id || !record.order_id) {
    return Response.json({ error: 'Notification record is incomplete.' }, { status: 400 })
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: subscriptions, error } = await supabase.from('admin_push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('admin_user_id', record.admin_user_id)
  if (error) {
    console.error('Could not load push subscriptions:', error.message)
    return Response.json({ error: 'Could not load subscriptions.' }, { status: 500 })
  }

  const vapidKeys = await webpush.importVapidKeys(JSON.parse(exportedVapidKeys), { extractable: false })
  const appServer = await webpush.ApplicationServer.new({
    contactInformation: 'mailto:support@immydrinks.com',
    vapidKeys,
  })
  const message = JSON.stringify({
    title: 'New Immy Drinks order',
    body: `Order #${record.order_id.slice(0, 8).toUpperCase()} is ready to review.`,
    url: `/admin/orders/${record.order_id}?notification_id=${encodeURIComponent(record.id)}`,
    notificationId: record.id,
    orderId: record.order_id,
    tag: `immy-order-${record.id}`,
  })

  let sent = 0
  let removed = 0
  let failed = 0
  await Promise.all((subscriptions ?? []).map(async (subscription: PushSubscriptionRow) => {
    const subscriber = appServer.subscribe({
      endpoint: subscription.endpoint,
      keys: { p256dh: subscription.p256dh, auth: subscription.auth },
    })
    try {
      await subscriber.pushTextMessage(message, { urgency: webpush.Urgency.High, ttl: 60 * 60 * 24 })
      sent += 1
    } catch (pushError) {
      if (pushError instanceof webpush.PushMessageError && pushError.isGone()) {
        const { error: deleteError } = await supabase.from('admin_push_subscriptions').delete().eq('id', subscription.id)
        if (deleteError) console.error('Could not remove expired subscription:', deleteError.message)
        else removed += 1
      } else {
        failed += 1
        console.error('Push delivery failed:', String(pushError))
      }
    }
  }))

  return Response.json({ sent, removed, failed })
})
