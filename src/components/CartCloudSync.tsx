import { useEffect, useRef, useState } from 'react'
import { useCartStore, type CartLine } from '@/lib/cart'
import { supabase } from '@/lib/supabase'

function parseCartLines(value: unknown): CartLine[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item): CartLine[] => {
    if (!item || typeof item !== 'object') return []
    const line = item as Record<string, unknown>
    if (!Number.isInteger(line.drinkId) || Number(line.drinkId) <= 0 || !Number.isInteger(line.quantity) || Number(line.quantity) <= 0) return []
    if (line.size != null && line.size !== 'standard' && line.size !== 'large') return []
    if (line.flavor != null && (typeof line.flavor !== 'string' || line.flavor.length > 80)) return []
    if (line.packaging != null && (typeof line.packaging !== 'string' || line.packaging.length > 80)) return []
    return [{ drinkId: Number(line.drinkId), quantity: Number(line.quantity), size: line.size as CartLine['size'], flavor: typeof line.flavor === 'string' ? line.flavor : null, packaging: typeof line.packaging === 'string' ? line.packaging : null }]
  })
}

function mergeCartLines(cloud: CartLine[], guest: CartLine[]) {
  const merged = new Map<string, CartLine>()
  const keyFor = (line: CartLine) => `${line.drinkId}:${line.size ?? 'single'}:${line.flavor ?? ''}:${line.packaging ?? ''}`
  for (const line of cloud) merged.set(keyFor(line), line)
  for (const line of guest) {
    const key = keyFor(line)
    const existing = merged.get(key)
    merged.set(key, existing ? { ...existing, quantity: Math.max(existing.quantity, line.quantity) } : line)
  }
  return [...merged.values()]
}

export default function CartCloudSync() {
  const lines = useCartStore((state) => state.lines)
  const replaceFromCloud = useCartStore((state) => state.replaceFromCloud)
  const resetAfterSignOut = useCartStore((state) => state.resetAfterSignOut)
  const [userId, setUserId] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [syncFailed, setSyncFailed] = useState(false)
  const [retryCount, setRetryCount] = useState(0)
  const saveSequence = useRef(0)
  const activeUser = useRef<string | null>(null)
  const readyRef = useRef(false)
  const loadingUser = useRef<string | null>(null)
  const loadSequence = useRef(0)
  const serializedLines = JSON.stringify(lines)

  useEffect(() => {
    if (!supabase) return
    const client = supabase
    let mounted = true

    async function connectCart(nextUserId: string | null) {
      const sequence = ++loadSequence.current
      if (!nextUserId) {
        if (activeUser.current) resetAfterSignOut()
        activeUser.current = null
        loadingUser.current = null
        readyRef.current = false
        if (mounted) { setUserId(null); setReady(false) }
        return
      }
      if (activeUser.current === nextUserId && (readyRef.current || loadingUser.current === nextUserId)) return
      if (activeUser.current && activeUser.current !== nextUserId) resetAfterSignOut()
      activeUser.current = nextUserId
      loadingUser.current = nextUserId
      readyRef.current = false
      if (mounted) { setUserId(nextUserId); setReady(false) }

      const { data, error } = await client
        .from('customer_carts')
        .select('items')
        .eq('user_id', nextUserId)
        .maybeSingle()
      if (!mounted || loadSequence.current !== sequence || activeUser.current !== nextUserId) return
      if (error) {
        loadingUser.current = null
        console.warn('Could not load the Supabase cart. Run supabase/customer-carts.sql to enable account cart sync.', error.message)
        return
      }

      const currentCart = useCartStore.getState()
      const cloudLines = parseCartLines(data?.items)
      const guestLines = currentCart.ownerId === null ? currentCart.lines : []
      const linesToUse = data
        ? currentCart.ownerId === nextUserId ? cloudLines : mergeCartLines(cloudLines, guestLines)
        : currentCart.ownerId === nextUserId ? currentCart.lines : guestLines
      replaceFromCloud(linesToUse, nextUserId)
      loadingUser.current = null
      readyRef.current = true
      if (mounted) setReady(true)
    }

    void client.auth.getSession().then(({ data, error }) => {
      if (error) console.warn('Could not check the session for cart sync.', error.message)
      else void connectCart(data.session?.user.id ?? null)
    })

    const { data: authListener } = client.auth.onAuthStateChange((_event, session) => {
      window.setTimeout(() => { void connectCart(session?.user.id ?? null) }, 0)
    })

    return () => {
      mounted = false
      loadSequence.current += 1
      authListener.subscription.unsubscribe()
    }
  }, [replaceFromCloud, resetAfterSignOut])

  useEffect(() => {
    if (!supabase || !userId || !ready) return
    const timeout = window.setTimeout(() => {
      const sequence = ++saveSequence.current
      void Promise.resolve(supabase!.from('customer_carts').upsert({
        user_id: userId,
        items: parseCartLines(JSON.parse(serializedLines) as unknown),
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' })).then(({ error }) => {
        if (sequence !== saveSequence.current) return
        setSyncFailed(Boolean(error))
        if (error) console.warn('Could not save the Supabase cart.', error.message)
      }).catch(() => {
        if (sequence === saveSequence.current) setSyncFailed(true)
      })
    }, 250)
    return () => window.clearTimeout(timeout)
  }, [serializedLines, userId, ready, retryCount])

  if (!syncFailed || !userId || !ready) return null
  return <div role="alert" className="fixed left-1/2 top-3 z-[90] -translate-x-1/2 rounded-xl bg-[#fff1ed] px-4 py-2 text-xs text-[#9b5140]">
    Bag sync failed. <button type="button" className="ml-1 underline" onClick={() => setRetryCount((count) => count + 1)}>Retry</button>
  </div>
}
