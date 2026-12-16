import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed.' }, 405)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceRoleKey) {
    console.error('Missing Supabase environment configuration.')
    return json({ error: 'Account deletion service is not configured.' }, 500)
  }

  const authHeader = request.headers.get('Authorization') ?? ''
  const token = authHeader.replace(/^Bearer\s+/i, '').trim()
  if (!token) {
    return json({ error: 'Sign in again before deleting your account.' }, 401)
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(token)
  if (userError || !userData.user) {
    return json({ error: 'Your session expired. Sign in again and retry.' }, 401)
  }

  const userId = userData.user.id

  const { data: blockingOrders, error: ordersError } = await supabaseAdmin
    .from('orders')
    .select('id, status')
    .eq('user_id', userId)
    .in('status', ['preparing', 'out_for_delivery'])

  if (ordersError) {
    console.error('Could not check active orders before account deletion:', ordersError.message)
    return json({ error: 'Could not verify your active orders. Please try again.' }, 500)
  }

  if (blockingOrders && blockingOrders.length > 0) {
    return json(
      {
        error:
          'You cannot delete your account while you have an order being prepared or out for delivery. Please wait until your order is completed.',
      },
      409,
    )
  }

  let reason = ''
  try {
    const body = await request.json() as { reason?: unknown }
    if (typeof body?.reason === 'string') {
      reason = body.reason.trim().slice(0, 100)
    }
  } catch {
    // Request body is optional
  }

  if (reason) {
    const { error: feedbackError } = await supabaseAdmin
      .from('account_deletion_reasons')
      .insert({ reason })
    if (feedbackError) {
      console.error('Could not save deletion reason:', feedbackError.message)
    }
  }

  const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(userId)
  if (deleteError) {
    console.error('Could not delete user account:', deleteError.message)
    return json({ error: 'Could not delete your account. Please try again.' }, 500)
  }

  return json({ success: true })
})
