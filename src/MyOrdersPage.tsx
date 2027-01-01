import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Check, ChevronDown, Clock3, LoaderCircle, MapPin, PackageCheck, RefreshCw, RotateCcw, ShoppingBag, XCircle } from 'lucide-react'
import FloatingNav from '@/components/FloatingNav'
import ConfirmDialog from '@/components/ConfirmDialog'
import { useCartStore } from '@/lib/cart'
import { fetchDrinks } from '@/lib/drinks'
import { fetchStoreSettings } from '@/lib/storeSettings'
import { useStoreOpenNow } from '@/hooks/useStoreOpenNow'
import { useAdminNotifications } from '@/components/AdminNotificationsProvider'
import { supabase } from '@/lib/supabase'

type OrderStatus = 'pending' | 'confirmed' | 'preparing' | 'out_for_delivery' | 'completed' | 'cancelled'
type OrderItem = { id: number; drink_id: number | null; drink_name: string; unit_price_ugx: number; quantity: number; size: 'standard' | 'large' | null; flavor: string | null; packaging: string | null }
type CustomerOrder = {
  id: string
  status: OrderStatus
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
type Account = { id: string; email: string }

const currency = (amount: number) => `UGX ${amount.toLocaleString('en-UG')}`
const statuses: OrderStatus[] = ['pending', 'confirmed', 'preparing', 'out_for_delivery', 'completed']
const labels = ['Received', 'Confirmed', 'Preparing', 'On the way', 'Completed']
type OrderFilter = 'all' | 'active' | 'past'
const cancellationWindowMs = 3 * 60 * 1000
const canCancelOrder = (order: CustomerOrder, now = Date.now()) => {
  const createdAt = Date.parse(order.created_at)
  const age = now - createdAt
  return ['pending', 'confirmed'].includes(order.status) && Number.isFinite(createdAt) && age >= 0 && age < cancellationWindowMs
}
const cancellationTimeLeft = (order: CustomerOrder, now: number) => {
  const seconds = Math.max(0, Math.ceil((Date.parse(order.created_at) + cancellationWindowMs - now) / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
const statusText: Record<OrderStatus, string> = {
  pending: 'Received',
  confirmed: 'Confirmed',
  preparing: 'Being prepared',
  out_for_delivery: 'On the way',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

async function fetchAccount(): Promise<Account | null> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.auth.getSession()
  if (error) throw error
  const user = data.session?.user
  return user ? { id: user.id, email: user.email ?? '' } : null
}

async function fetchOrders(userId: string, historyLimit: number): Promise<{ orders: CustomerOrder[]; hasMore: boolean }> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const columns = 'id, status, payment_method, subtotal_ugx, delivery_phone, delivery_neighborhood, building_name, floor, room_number, created_at, order_items(id, drink_id, drink_name, unit_price_ugx, quantity, size, flavor, packaging)'
  const [active, history] = await Promise.all([
    supabase.from('orders').select(columns).eq('user_id', userId).not('status', 'in', '(completed,cancelled)').order('created_at', { ascending: false }),
    supabase.from('orders').select(columns).eq('user_id', userId).in('status', ['completed', 'cancelled']).order('created_at', { ascending: false }).order('id', { ascending: false }).range(0, historyLimit),
  ])
  if (active.error) throw active.error
  if (history.error) throw history.error
  const past = (history.data ?? []) as unknown as CustomerOrder[]
  return { orders: [...(active.data ?? []) as unknown as CustomerOrder[], ...past.slice(0, historyLimit)], hasMore: past.length > historyLimit }
}

function OrderCard({ order, onCancel, cancelling, onReorder, reordered, isStoreOpen, now }: { order: CustomerOrder; onCancel: (order: CustomerOrder) => void; cancelling: boolean; onReorder: (order: CustomerOrder) => void; reordered: boolean; isStoreOpen: boolean; now: number }) {
  const isCancelled = order.status === 'cancelled'
  const currentStep = Math.max(0, statuses.indexOf(order.status))
  const cancellationAllowed = canCancelOrder(order, now)
  const cancelableStatus = ['pending', 'confirmed'].includes(order.status)

  return <article className="overflow-hidden rounded-[24px] border border-[#e9ece5] bg-white">
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#edf0ea] px-5 py-4 sm:px-6">
      <div><div className="flex flex-wrap items-center gap-2"><h2 className="font-heading text-base font-semibold text-[#314c35]">Order #{order.id.slice(0, 3).toUpperCase()}</h2><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${isCancelled ? 'bg-[#fff1ed] text-[#9b5140]' : order.status === 'completed' ? 'bg-[#eaf4eb] text-[#4d805d]' : 'bg-[#f3f6ee] text-[#6d8b73]'}`}>{statusText[order.status]}</span></div><p className="mt-1.5 text-[11px] text-[#89978e]">Placed {new Date(order.created_at).toLocaleString('en-UG', { dateStyle: 'medium', timeStyle: 'short' })}</p></div>
      <p className="text-sm font-semibold text-[#314c35]">{currency(order.subtotal_ugx)}</p>
    </div>

    {!isCancelled && <div className="px-5 pt-5 sm:px-6"><ol aria-label={`Order progress: ${statusText[order.status]}`} className="grid grid-cols-5 gap-1">
      {labels.map((label, index) => <li key={label} className="min-w-0 text-center"><span className={`mx-auto grid size-7 place-items-center rounded-full ${index <= currentStep ? 'bg-[#176b3a] text-white' : 'bg-[#eef1eb] text-[#9aa69e]'}`}>{index < currentStep ? <Check size={14} /> : index === currentStep ? <span className="size-2 rounded-full bg-current" /> : <span className="size-1.5 rounded-full bg-current" />}</span><span className={`mt-2 block truncate text-[9px] sm:text-[10px] ${index <= currentStep ? 'font-medium text-[#4d7257]' : 'text-[#a0aaa2]'}`}>{label}</span></li>)}
    </ol></div>}

    <div className="grid gap-5 px-5 py-5 sm:px-6 md:grid-cols-[1fr_230px]">
      <div><h3 className="text-xs font-semibold text-[#5d7165]">Your drinks</h3><ul className="mt-3 grid gap-3">{order.order_items.map((item) => <li key={item.id} className="flex items-center justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-medium text-[#314c35]">{item.quantity} × {item.drink_name}{item.flavor ? " · " + item.flavor : ""}</p><p className="mt-0.5 text-[11px] text-[#89978e]">{[item.packaging, item.size ? (item.size === 'standard' ? 'Standard' : 'Large') : null, `${currency(item.unit_price_ugx)} each`].filter(Boolean).join(' · ')}</p></div><p className="shrink-0 text-xs font-medium text-[#506c59]">{currency(item.unit_price_ugx * item.quantity)}</p></li>)}</ul></div>
      <div className="order-delivery-panel rounded-2xl bg-[#fafbf8] p-4"><div className="flex items-center gap-2 text-xs font-semibold text-[#40574a]"><MapPin size={14} className="text-[#438666]" />Delivery address</div><p className="mt-2 text-xs font-medium text-[#314c35]">{[order.delivery_neighborhood, order.building_name].filter(Boolean).join(' · ') || 'Address on file'}</p>{(order.floor || order.room_number) && <p className="mt-1 text-[11px] text-[#89978e]">{[order.floor && `Floor ${order.floor}`, order.room_number && `Room ${order.room_number}`].filter(Boolean).join(' · ')}</p>}<p className="mt-2 text-[11px] text-[#71857a]">{order.delivery_phone}</p><div className="mt-3 flex items-center gap-1.5 border-t border-[#e8ece5] pt-3 text-[10px] text-[#71857a]"><ShoppingBag size={12} />{order.payment_method === 'cash' ? 'Cash' : 'Mobile Money'}<span className="ml-auto inline-flex items-center gap-1 rounded-full bg-[#eaf3e9] px-2 py-1 font-medium text-[#52795b]"><Clock3 size={11} />10–15 min</span></div></div>
    </div>

    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#edf0ea] px-5 py-3 sm:px-6">
      <p className="text-[11px] text-[#89978e]">{isCancelled ? 'This order was cancelled.' : order.status === 'completed' ? 'Thanks for ordering with Immy Drinks.' : cancelableStatus && cancellationAllowed ? `You can cancel for ${cancellationTimeLeft(order, now)} more.` : cancelableStatus ? 'The 3-minute cancellation window has closed.' : 'We’ll keep this status updated as your order progresses.'}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => onCancel(order)} disabled={!cancellationAllowed || cancelling} title={cancelableStatus && !cancellationAllowed ? 'The 3-minute cancellation window has expired.' : order.status === 'preparing' ? 'Orders can’t be cancelled once preparation starts.' : order.status === 'out_for_delivery' ? 'Orders can’t be cancelled once they’re on the way.' : undefined} className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[11px] font-semibold transition ${cancellationAllowed ? 'border-[#eadbd6] text-[#9b5140] hover:bg-[#fff1ed]' : 'cursor-not-allowed border-[#e7e9e5] text-[#9aa49d] opacity-70'}`}>{cancelling ? <LoaderCircle size={13} className="animate-spin" /> : <XCircle size={13} />}{isCancelled ? 'Cancelled' : order.status === 'preparing' ? 'Preparing' : order.status === 'out_for_delivery' ? 'On the way' : order.status === 'completed' ? 'Completed' : cancellationAllowed ? 'Cancel order' : 'Can’t cancel'}</button>
        <button type="button" onClick={() => onReorder(order)} disabled={!isStoreOpen} title={!isStoreOpen ? 'Reordering is unavailable while the store is closed.' : undefined} className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:border-[#e7e9e5] disabled:bg-[#f1f2ee] disabled:text-[#8c978e] ${reordered ? 'border-[#8ab39a] bg-[#eaf4eb] text-[#4d805d]' : 'border-[#e2e9e1] text-[#4b7057] hover:bg-[#f2f6f0]'}`}>{!isStoreOpen ? <RotateCcw size={13} /> : reordered ? <Check size={13} /> : <RotateCcw size={13} />}{!isStoreOpen ? 'Store is closed' : reordered ? 'Added to bag' : 'Reorder'}</button>
        <a href={`/order-confirmation?order_id=${encodeURIComponent(order.id)}`} className="inline-flex items-center gap-1.5 rounded-full border border-[#e2e9e1] px-3.5 py-2 text-[11px] font-semibold text-[#4b7057] transition hover:bg-[#f2f6f0]">Order details <ArrowRight size={13} /></a>
      </div>
    </div>
  </article>
}

export default function MyOrdersPage() {
  const queryClient = useQueryClient()
  const accountQuery = useQuery({ queryKey: ['orders-account'], queryFn: fetchAccount, retry: false })
  const storeSettingsQuery = useQuery({ queryKey: ['store-settings'], queryFn: fetchStoreSettings, refetchInterval: 60_000 })
  const { isAdmin } = useAdminNotifications()
  const isStoreOpen = useStoreOpenNow(storeSettingsQuery.data?.weekly_hours)
  const canOrder = isStoreOpen || isAdmin
  const account = accountQuery.data
  const [historyLimit, setHistoryLimit] = useState(50)
  const ordersQuery = useQuery({
    queryKey: ['my-orders', account?.id, historyLimit],
    queryFn: () => fetchOrders(account!.id, historyLimit),
    enabled: Boolean(account),
  })
  const [refreshing, setRefreshing] = useState(false)
  const [filter, setFilter] = useState<OrderFilter>('all')
  const [completedExpanded, setCompletedExpanded] = useState(false)
  const [cancelDialogOrder, setCancelDialogOrder] = useState<CustomerOrder | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [reorderedOrderId, setReorderedOrderId] = useState<string | null>(null)
  const [reorderNotice, setReorderNotice] = useState('')
  const [ordersLive, setOrdersLive] = useState(false)
  const addMany = useCartStore((state) => state.addMany)
  const drinksQuery = useQuery({ queryKey: ['drinks'], queryFn: () => fetchDrinks(), staleTime: 60_000 })

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!supabase || !account?.id) return
    let active = true
    const channel = supabase.channel(`customer-orders:${account.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'orders', filter: `user_id=eq.${account.id}`,
      }, () => {
        void queryClient.invalidateQueries({ queryKey: ['my-orders', account.id] })
      })
      .subscribe((status) => {
        if (!active) return
        setOrdersLive(status === 'SUBSCRIBED')
        if (status === 'SUBSCRIBED') void queryClient.invalidateQueries({ queryKey: ['my-orders', account.id] })
      })
    return () => {
      active = false
      void supabase?.removeChannel(channel)
    }
  }, [account?.id, queryClient])
  const orders = useMemo(() => ordersQuery.data?.orders ?? [], [ordersQuery.data?.orders])
  const activeCount = orders.filter((order) => !['completed', 'cancelled'].includes(order.status)).length
  const completedCount = orders.filter((order) => order.status === 'completed').length
  const filteredOrders = useMemo(() => orders.filter((order) => {
    if (filter === 'active') return !['completed', 'cancelled'].includes(order.status)
    if (filter === 'past') return ['completed', 'cancelled'].includes(order.status)
    return true
  }), [filter, orders])
  const completedOrders = filteredOrders.filter((order) => order.status === 'completed')
  const visibleOrders = filteredOrders.filter((order) => order.status !== 'completed')
  const cancelMutation = useMutation({
    mutationFn: async (order: CustomerOrder) => {
      if (!supabase) throw new Error('Supabase is not configured.')
      if (!canCancelOrder(order)) throw new Error('The 3-minute cancellation window has expired.')
      const { data, error } = await supabase.from('orders')
        .update({ status: 'cancelled' })
        .eq('id', order.id)
        .eq('status', order.status)
        .select('id')
        .maybeSingle()
      if (error) throw error
      if (!data) throw new Error('This order has already moved forward. Refresh the page to see its latest status.')
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['my-orders', account?.id] }),
  })

  function requestCancel(order: CustomerOrder) {
    if (!canCancelOrder(order, Date.now())) return
    setCancelDialogOrder(order)
  }

  function confirmCancelOrder() {
    if (!cancelDialogOrder) return
    cancelMutation.mutate(cancelDialogOrder)
    setCancelDialogOrder(null)
  }

  async function refreshOrders() {
    setRefreshing(true)
    try {
      await ordersQuery.refetch()
    } finally {
      setRefreshing(false)
    }
  }

  function reorder(order: CustomerOrder) {
    if (!canOrder) return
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
      setReorderedOrderId(order.id)
      setReorderNotice(`Added ${addedCount} ${addedCount === 1 ? 'drink' : 'drinks'} from Order #${order.id.slice(0, 3).toUpperCase()} to your bag.`)
    } else {
      setReorderNotice('Those drinks are currently unavailable on the menu.')
    }
  }

  return <div className="min-h-screen bg-[#fffbf4] px-5 pb-32 text-[#26352a] sm:px-8">
    <div className="mx-auto max-w-[1040px]">
      <header className="flex items-center py-5 sm:py-7"><a href="/" className="flex items-center gap-2.5 text-[#2c4934]" aria-label="Immy Drinks home"><img src="/immy-drinks-logo.png" alt="" className="size-11 object-contain" /><span className="font-heading text-lg font-semibold tracking-tight">Immy Drinks</span></a></header>
      <main className="pt-4 sm:pt-8">
        <p className="text-xs font-medium uppercase tracking-[.16em] text-[#83a18d]">Order history</p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3"><div><h1 className="font-heading text-3xl font-semibold tracking-[-.045em] text-[#214b31] sm:text-4xl">My orders</h1><p className="mt-2 text-sm text-[#7e8e84]">Follow each order from preparation through delivery.</p></div><div className="flex items-center gap-2">{account && <span role="status" className={`inline-flex h-9 items-center gap-2 rounded-full px-3 text-[10px] font-medium ${ordersLive ? 'bg-[#eaf3e9] text-[#4b7b58]' : 'bg-[#f3f5ee] text-[#7e8e84]'}`}><span className={`size-1.5 rounded-full ${ordersLive ? 'bg-[#438666]' : 'bg-[#a2ada6]'}`} />{ordersLive ? 'Live' : 'Reconnecting'}</span>}{account && <button type="button" onClick={() => void refreshOrders()} disabled={refreshing || ordersQuery.isFetching} className="inline-flex h-10 items-center gap-2 rounded-full border border-[#e4e9e2] bg-white px-4 text-xs font-medium text-[#587064] transition hover:bg-[#f1f6f1] disabled:opacity-50"><RefreshCw size={14} className={refreshing || ordersQuery.isFetching ? 'animate-spin' : ''} />Refresh</button>}</div></div>
        {!isStoreOpen && <p role="status" className="mt-4 rounded-xl bg-[#f1f2ee] px-4 py-3 text-xs leading-5 text-[#68766c]">{isAdmin ? 'Admin preview: the store is closed for customers, but reordering is enabled for you.' : 'The store is closed right now. Reordering will be available when we reopen.'}</p>}

        {accountQuery.isLoading ? <div className="mt-7 rounded-[24px] border border-[#e9ece5] bg-white p-10 text-center text-sm text-[#899990]">Checking your account…</div>
          : accountQuery.isError ? <div role="alert" className="mt-7 rounded-[24px] border border-[#e9ece5] bg-white p-6 text-sm text-[#9b5140]">{accountQuery.error.message}</div>
            : !account ? <section className="mt-7 rounded-[24px] border border-[#e9ece5] bg-white p-7 sm:p-9"><span className="grid size-12 place-items-center rounded-2xl bg-[#e7f1e8] text-[#438666]"><PackageCheck size={21} /></span><h2 className="mt-4 font-heading text-xl font-semibold text-[#314c35]">Sign in to see your orders</h2><p className="mt-2 max-w-lg text-sm leading-6 text-[#89978e]">Your orders will appear here after you sign in with the account you used at checkout.</p><a href="/signup" className="mt-5 inline-flex rounded-full bg-[#176b3a] px-5 py-3 text-xs font-semibold text-white transition hover:bg-[#12542e]">Sign in</a></section>
              : ordersQuery.isLoading ? <div className="mt-7 rounded-[24px] border border-[#e9ece5] bg-white p-10 text-center text-sm text-[#899990]">Loading your orders…</div>
                : ordersQuery.isError ? <div role="alert" className="mt-7 rounded-[24px] border border-[#e9ece5] bg-white p-6 text-sm text-[#9b5140]">We couldn’t load your orders: {ordersQuery.error.message}</div>
                  : orders.length ? <>
                    <section aria-label="Order totals" className="mt-7 grid grid-cols-3 gap-2 sm:gap-3">
                      {[['All orders', orders.length], ['In progress', activeCount], ['Completed', completedCount]].map(([label, count]) => <div key={label} className="rounded-2xl border border-[#e9ece5] bg-white p-3 sm:p-4"><p className="text-[10px] text-[#89978e] sm:text-xs">{label}</p><p className="mt-1 font-heading text-xl font-semibold text-[#314c35] sm:text-2xl">{count}</p></div>)}
                    </section>
                    <div className="mt-5 flex w-fit max-w-full gap-1 rounded-full border border-[#e8ece5] bg-white p-1" role="group" aria-label="Filter orders">
                      {([['all', 'All'], ['active', 'In progress'], ['past', 'Past orders']] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)} className={`rounded-full px-3 py-2 text-[11px] font-medium transition sm:px-4 ${filter === value ? 'bg-[#176b3a] text-white shadow-sm' : 'text-[#62766b] hover:bg-[#f1f6f1]'}`}>{label}<span className={`ml-1.5 ${filter === value ? 'text-white/75' : 'text-[#93a097]'}`}>{value === 'all' ? orders.length : value === 'active' ? activeCount : orders.length - activeCount}</span></button>)}
                    </div>
                    {cancelMutation.isError && <p role="alert" className="mt-4 rounded-xl bg-[#fff1ed] px-4 py-3 text-xs text-[#9b5140]">{cancelMutation.error.message}</p>}
                    {reorderNotice && <p role="status" className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#edf5ed] px-4 py-3 text-xs text-[#4f7758]"><span>{reorderNotice}</span><a href="/cart" className="font-semibold text-[#176b3a] hover:underline">View bag</a></p>}
                    {ordersQuery.data?.hasMore && <button type="button" disabled={ordersQuery.isFetching} onClick={() => setHistoryLimit((limit) => limit + 50)} className="mt-4 rounded-full border px-4 py-2 text-xs">Load more history</button>}
                    {filteredOrders.length ? <div className="mt-4 grid gap-4">{visibleOrders.map((order) => <OrderCard key={order.id} order={order} onCancel={requestCancel} cancelling={cancelMutation.isPending && cancelMutation.variables?.id === order.id} onReorder={reorder} reordered={reorderedOrderId === order.id} isStoreOpen={canOrder} now={now} />)}{completedOrders.length > 0 && <section className="overflow-hidden rounded-[24px] border border-[#e9ece5] bg-white"><button type="button" aria-expanded={completedExpanded} onClick={() => setCompletedExpanded((expanded) => !expanded)} className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-[#f8faf7] sm:px-6"><span className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-xl bg-[#eaf3e9] text-[#438666]"><PackageCheck size={17} /></span><span><span className="block text-sm font-semibold text-[#314c35]">Completed orders</span><span className="mt-0.5 block text-[11px] text-[#89978e]">{completedOrders.length} {completedOrders.length === 1 ? 'order' : 'orders'} in your history</span></span></span><ChevronDown size={17} className={`shrink-0 text-[#71857a] transition-transform ${completedExpanded ? 'rotate-180' : ''}`} /></button>{completedExpanded && <div className="grid gap-4 border-t border-[#edf0ea] bg-[#f8faf7] p-4 sm:p-5">{completedOrders.map((order) => <OrderCard key={order.id} order={order} onCancel={requestCancel} cancelling={cancelMutation.isPending && cancelMutation.variables?.id === order.id} onReorder={reorder} reordered={reorderedOrderId === order.id} isStoreOpen={canOrder} now={now} />)}</div>}</section>}</div>
                      : <section className="mt-4 rounded-[24px] border border-dashed border-[#d9e3da] bg-white/60 px-6 py-10 text-center"><p className="font-heading text-base font-semibold text-[#314c35]">No {filter === 'active' ? 'orders in progress' : 'past orders'}</p><p className="mt-1 text-sm text-[#89978e]">{filter === 'active' ? 'New orders will show up here as soon as they’re placed.' : 'Completed and cancelled orders will appear here.'}</p></section>}
                  </>
                    : <section className="mt-7 grid min-h-[300px] place-items-center rounded-[24px] border border-dashed border-[#d9e3da] bg-white/60 px-6 text-center"><div><span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#e7f1e8] text-[#4b8a65]"><PackageCheck size={23} /></span><h2 className="mt-4 font-heading text-lg font-semibold text-[#314c35]">No orders yet</h2><p className="mt-1 text-sm text-[#89978e]">When you place an order, you can track it here.</p><a href="/#menu" className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#176b3a] px-5 py-3 text-xs font-semibold text-white transition hover:bg-[#12542e]">Browse drinks <ArrowRight size={14} /></a></div></section>}
      </main>
      <ConfirmDialog open={Boolean(cancelDialogOrder)} eyebrow={cancelDialogOrder ? `Order #${cancelDialogOrder.id.slice(0, 3).toUpperCase()}` : undefined} title="Cancel this order?" description="You can cancel within 3 minutes of placing the order. Once cancelled, it can’t be undone." confirmLabel="Cancel order" cancelLabel="Keep order" onConfirm={confirmCancelOrder} onClose={() => setCancelDialogOrder(null)} />
      <FloatingNav active="orders" />
    </div>
  </div>
}
