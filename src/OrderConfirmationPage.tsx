import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Check, Clock3, MapPin, RotateCcw, ShoppingBag } from 'lucide-react'
import { useCartStore } from '@/lib/cart'
import { fetchDrinks } from '@/lib/drinks'
import { fetchStoreSettings } from '@/lib/storeSettings'
import { useStoreOpenNow } from '@/hooks/useStoreOpenNow'
import { useAdminNotifications } from '@/components/AdminNotificationsProvider'
import { hapticSuccess } from '@/lib/haptics'
import { supabase } from '@/lib/supabase'
import FloatingNav from '@/components/FloatingNav'

type OrderItem = { id: number; drink_id: number | null; drink_name: string; unit_price_ugx: number; quantity: number; size: 'standard' | 'large' | null; flavor: string | null; packaging: string | null }
type OrderDetails = {
  id: string
  status: string
  payment_method: 'cash' | 'mobile-money'
  subtotal_ugx: number
  delivery_phone: string
  delivery_neighborhood: string
  building_name: string
  floor: string
  room_number: string
  created_at: string
  order_items: OrderItem[]
}

const currency = (amount: number) => `UGX ${amount.toLocaleString('en-UG')}`

async function fetchOrder(orderId: string): Promise<OrderDetails> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase
    .from('orders')
    .select('id, status, payment_method, subtotal_ugx, delivery_phone, delivery_neighborhood, building_name, floor, room_number, created_at, order_items(id, drink_id, drink_name, unit_price_ugx, quantity, size, flavor, packaging)')
    .eq('id', orderId)
    .single()
  if (error) throw error
  return data as unknown as OrderDetails
}

export default function OrderConfirmationPage() {
  const orderId = new URLSearchParams(window.location.search).get('order_id') ?? ''
  const queryClient = useQueryClient()
  const [orderLive, setOrderLive] = useState(false)
  const [reordered, setReordered] = useState(false)
  const [reorderNotice, setReorderNotice] = useState('')
  const addMany = useCartStore((state) => state.addMany)
  const { isAdmin } = useAdminNotifications()
  const orderQuery = useQuery({
    queryKey: ['order-confirmation', orderId],
    queryFn: () => fetchOrder(orderId),
    enabled: Boolean(orderId && supabase),
    retry: false,
  })
  const settingsQuery = useQuery({ queryKey: ['store-settings'], queryFn: fetchStoreSettings, refetchInterval: 60_000 })
  const drinksQuery = useQuery({ queryKey: ['drinks'], queryFn: () => fetchDrinks(), staleTime: 60_000 })
  const isStoreOpen = useStoreOpenNow(settingsQuery.data?.weekly_hours)
  const canOrder = isStoreOpen || isAdmin
  const order = orderQuery.data
  const isCompleted = order?.status === 'completed'

  function handleReorder() {
    if (!order || !canOrder) return
    const catalog = drinksQuery.data ?? []
    let addedCount = 0
    const additions: import('@/lib/cart').CartLine[] = []
    for (const item of order.order_items) {
      const match = item.drink_id != null ? catalog.find((drink) => drink.id === item.drink_id) : catalog.find((drink) => drink.name.trim().toLowerCase() === item.drink_name.trim().toLowerCase())
      if (!match) continue
      const size = item.size ?? (match.has_sizes ? 'standard' : null)
      additions.push({ drinkId: match.id, size, flavor: item.flavor ?? null, packaging: item.packaging ?? null, quantity: item.quantity })
      addedCount += item.quantity
    }
    if (addedCount > 0) {
      addMany(additions)
      hapticSuccess()
      setReordered(true)
      setReorderNotice(`Added ${addedCount} ${addedCount === 1 ? 'drink' : 'drinks'} to your bag.`)
    } else {
      setReorderNotice('Those drinks are currently unavailable on the menu.')
    }
  }

  useEffect(() => {
    if (!supabase || !/^[0-9a-f-]{36}$/i.test(orderId)) return
    let active = true
    let channel: ReturnType<typeof supabase.channel> | null = null
    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) throw error
      if (!active || !data.session?.user) return
      channel = supabase!.channel(`order-confirmation:${orderId}`)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${orderId}` }, () => {
          void queryClient.invalidateQueries({ queryKey: ['order-confirmation', orderId] })
        })
        .subscribe((status) => {
          if (!active) return
          setOrderLive(status === 'SUBSCRIBED')
          if (status === 'SUBSCRIBED') void queryClient.invalidateQueries({ queryKey: ['order-confirmation', orderId] })
        })
    }).catch(() => {
      if (active) setOrderLive(false)
    })
    return () => {
      active = false
      if (channel) void supabase?.removeChannel(channel)
    }
  }, [orderId, queryClient])

  return <div className="min-h-screen bg-[#fffbf4] px-5 pb-32 text-[#26352a] sm:px-8">
    <div className="mx-auto max-w-[760px]">
      <header className="flex items-center py-5 sm:py-7">
        <a href="/" className="flex items-center gap-2.5 text-[#2c4934]" aria-label="Back to Immy Drinks home"><img src="/immy-drinks-logo.png" alt="" className="size-11 shrink-0 object-contain" /><span className="font-heading text-lg font-semibold tracking-tight">Immy Drinks</span></a>
      </header>

      {orderQuery.isLoading ? <div className="mt-12 rounded-[28px] border border-[#e9ece5] bg-white p-10 text-center text-sm text-[#899990]">Loading your order…</div>
        : !order ? <main className="mt-12 rounded-[28px] border border-[#e9ece5] bg-white p-8 text-center sm:p-12"><span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#f4f1e9] text-[#78907d]"><ShoppingBag size={23} /></span><h1 className="mt-4 font-heading text-xl font-semibold text-[#214b31]">We couldn’t find that order</h1><p className="mt-2 text-sm leading-6 text-[#89978e]">Open the order confirmation from checkout or return to the menu to start a new order.</p><a href="/" className="mt-5 inline-flex rounded-full bg-[#176b3a] px-5 py-3 text-xs font-semibold text-white transition hover:bg-[#12542e]">Explore the menu</a></main>
          : <main className="mt-8">
            <section className="confirmation-hero rounded-[28px] bg-[#eaf3e9] p-6 sm:p-9">
              <span className="grid size-12 place-items-center rounded-2xl bg-white text-[#24764d]"><Check size={23} /></span>
              <p className="mt-5 text-xs font-medium uppercase tracking-[.16em] text-[#73947d]">Order received</p>
              <h1 className="mt-1 font-heading text-3xl font-semibold tracking-[-.04em] text-[#214b31] sm:text-4xl">Thanks for your order</h1>
              <p className="mt-2 max-w-lg text-sm leading-6 text-[#71857a]">We’ve saved your order. We’ll coordinate your payment with you.</p>
              <div className="mt-5 flex flex-wrap items-center gap-2"><span className="rounded-full bg-white/80 px-3 py-1.5 text-[11px] font-medium text-[#50715a]">Order #{order.id.slice(0, 3).toUpperCase()}</span><span className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3 py-1.5 text-[11px] font-semibold text-[#50715a]"><Clock3 size={13} />10–15 min</span><span className="rounded-full bg-white/80 px-3 py-1.5 text-[11px] font-medium capitalize text-[#50715a]">{order.status.replace(/_/g, ' ')}</span><span role="status" className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[10px] font-medium ${orderLive ? 'bg-[#dceee0] text-[#36714e]' : 'bg-white/70 text-[#71857a]'}`}><span className={`size-1.5 rounded-full ${orderLive ? 'bg-[#438666]' : 'bg-[#a2ada6]'}`} />{orderLive ? 'Live updates' : 'Reconnecting'}</span></div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {isCompleted ? (
                  <button
                    type="button"
                    onClick={handleReorder}
                    disabled={!canOrder}
                    title={!canOrder ? 'Reordering is unavailable while the store is closed.' : undefined}
                    className={`inline-flex h-9 items-center gap-2 rounded-full px-4 text-xs font-semibold shadow-sm transition disabled:cursor-not-allowed disabled:bg-[#dfe5df] disabled:text-[#78877b] disabled:shadow-none ${reordered ? 'bg-[#dceee0] text-[#236742]' : 'bg-[#176b3a] text-white hover:bg-[#12542e]'}`}
                  >
                    {reordered ? <Check size={14} /> : <RotateCcw size={14} />}
                    {!canOrder ? 'Store is closed' : reordered ? 'Added to bag' : 'Reorder'}
                  </button>
                ) : (
                  <a href="/orders" className="inline-flex h-9 items-center gap-2 rounded-full bg-[#176b3a] px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-[#12542e]"><Clock3 size={14} />Track order <ArrowRight size={13} /></a>
                )}
                <a href="/" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#cdddcf] bg-white/70 px-4 text-xs font-semibold text-[#42634f] transition hover:bg-white">Order more <ArrowRight size={13} /></a>
              </div>
              {reorderNotice && <p role="status" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/80 px-3.5 py-2.5 text-xs text-[#4f7758]"><span>{reorderNotice}</span><a href="/cart" className="font-semibold text-[#176b3a] hover:underline">View bag</a></p>}
            </section>

            <div className="mt-5 grid gap-5 md:grid-cols-[1fr_280px]">
              <section className="rounded-[24px] border border-[#e9ece5] bg-white p-5 sm:p-6">
                <h2 className="font-heading text-base font-semibold text-[#314c35]">Your drinks</h2>
                <div className="mt-4 grid gap-4">{order.order_items.map((item) => <div key={item.id} className="flex items-center justify-between gap-4"><div className="min-w-0"><p className="truncate text-sm font-semibold text-[#314c35]">{item.drink_name}{item.flavor ? " · " + item.flavor : ""}</p><p className="mt-1 text-xs text-[#89978e]">{[item.packaging, item.size ? (item.size === 'standard' ? 'Standard' : 'Large') : null, `Qty ${item.quantity}`, `${currency(item.unit_price_ugx)} each`].filter(Boolean).join(' · ')}</p></div><p className="shrink-0 text-sm font-medium text-[#506c59]">{currency(item.unit_price_ugx * item.quantity)}</p></div>)}</div>
                <div className="my-4 border-t border-dashed border-[#e5e9e2]" />
                <div className="flex justify-between text-sm font-semibold text-[#314c35]"><span>Drinks subtotal</span><span>{currency(order.subtotal_ugx)}</span></div>
              </section>

              <aside className="h-fit rounded-[24px] border border-[#e9ece5] bg-white p-5 sm:p-6">
                <div className="flex items-center gap-2"><MapPin size={17} className="text-[#438666]" /><h2 className="font-heading text-base font-semibold text-[#314c35]">Delivery details</h2></div>
                <p className="mt-4 text-sm font-semibold text-[#314c35]">{order.delivery_neighborhood}</p>
                <p className="mt-1 text-xs leading-5 text-[#71857a]">{order.building_name} · Floor {order.floor} · Room {order.room_number}</p>
                <p className="mt-3 text-xs text-[#71857a]">{order.delivery_phone}</p>
                <div className="my-4 border-t border-dashed border-[#e5e9e2]" />
                <p className="text-xs font-semibold text-[#314c35]">{order.payment_method === 'cash' ? 'Cash' : 'Mobile Money'}</p>
                {order.payment_method === 'mobile-money' && <div className="mt-2 text-xs leading-5 text-[#71857a]">{settingsQuery.data?.mtn_mobile_money && <p>MTN MoMo: <span className="font-semibold text-[#40574a]">{settingsQuery.data.mtn_mobile_money}</span></p>}{settingsQuery.data?.airtel_money && <p>Airtel Money: <span className="font-semibold text-[#40574a]">{settingsQuery.data.airtel_money}</span></p>}{!settingsQuery.data?.mtn_mobile_money && !settingsQuery.data?.airtel_money && <p>We’ll share the payment number with you shortly.</p>}</div>}
              </aside>
            </div>
            <p className="mt-5 text-center text-[11px] text-[#94a098]">Placed {new Date(order.created_at).toLocaleString('en-UG', { dateStyle: 'medium', timeStyle: 'short' })}</p>
          </main>}
    </div>
    <FloatingNav active="home" />
  </div>
}
