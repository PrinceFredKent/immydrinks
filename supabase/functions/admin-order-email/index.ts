import { createClient } from 'npm:@supabase/supabase-js@2'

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
  const expectedSecret = Deno.env.get('IMMY_EMAIL_WEBHOOK_SECRET') ?? ''
  const providedSecret = request.headers.get('x-immy-email-secret') ?? ''
  if (!expectedSecret || !matchesSecret(providedSecret, expectedSecret)) {
    return new Response('Unauthorized', { status: 401 })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const gmailClientId = Deno.env.get('GMAIL_CLIENT_ID')
  const gmailClientSecret = Deno.env.get('GMAIL_CLIENT_SECRET')
  const gmailRefreshToken = Deno.env.get('GMAIL_REFRESH_TOKEN')
  const fromEmail = Deno.env.get('GMAIL_FROM_EMAIL')
  const siteUrl = Deno.env.get('IMMY_SITE_URL')?.replace(/\/$/, '')
  if (!supabaseUrl || !serviceRoleKey || !gmailClientId || !gmailClientSecret || !gmailRefreshToken || !fromEmail || !siteUrl) {
    console.error('Missing order email sender configuration.')
    return Response.json({ error: 'Email sender is not configured.' }, { status: 500 })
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
  const { data: admin, error } = await supabase.auth.admin.getUserById(record.admin_user_id)
  if (error || !admin.user?.email) {
    console.error('Could not find admin alert email:', error?.message ?? 'Email is missing.')
    return Response.json({ error: 'Could not find admin email.' }, { status: 500 })
  }

  const orderCode = record.order_id.slice(0, 8).toUpperCase()
  const orderUrl = `${siteUrl}/admin/orders/${encodeURIComponent(record.order_id)}`
  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: gmailClientId,
      client_secret: gmailClientSecret,
      refresh_token: gmailRefreshToken,
      grant_type: 'refresh_token',
    }),
  })
  if (!tokenResponse.ok) {
    console.error('Google rejected Gmail token refresh:', tokenResponse.status, await tokenResponse.text())
    return Response.json({ error: 'Could not authorize Gmail sender.' }, { status: 502 })
  }

  const { access_token: accessToken } = await tokenResponse.json() as { access_token?: string }
  if (!accessToken) return Response.json({ error: 'Google returned no access token.' }, { status: 502 })

  const message = [
    `From: ${fromEmail}`,
    `To: ${admin.user.email}`,
    `Subject: New Immy Drinks order #${orderCode}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    `A new order (#${orderCode}) has been placed. Review it here: ${orderUrl}`,
  ].join('\r\n')
  const messageBytes = new TextEncoder().encode(message)
  let binaryMessage = ''
  for (const byte of messageBytes) binaryMessage += String.fromCharCode(byte)
  const raw = btoa(binaryMessage).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
  const sendResponse = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw }),
  })
  if (!sendResponse.ok) {
    console.error('Gmail API rejected order email:', sendResponse.status, await sendResponse.text())
    return Response.json({ error: 'Gmail could not send the order alert.' }, { status: 502 })
  }
  return Response.json({ sent: true })
})
