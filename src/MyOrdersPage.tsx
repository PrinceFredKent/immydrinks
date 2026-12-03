import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { ArrowRight, Check, Clock3, MapPin, PackageCheck, RefreshCw, ShoppingBag } from 'lucide-react'
import FloatingNav from '@/components/FloatingNav'
import { supabase } from '@/lib/supabase'

type OrderStatus = 'pending' | 'confirmed' | 'preparing' | 'out_for_delivery' | 'completed' | 'cancelled'
type OrderItem = { id: number; drink_name: string; unit_price_ugx: number; quantity: number; size: 'standard' | 'large' | null; flavor: string | null }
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

async function fetchOrders(userId: string): Promise<CustomerOrder[]> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase
    .from('orders')
    .select('id, status, payment_method, subtotal_ugx, delivery_phone, delivery_neighborhood, building_name, floor, room_number, created_at, order_items(id, drink_name, unit_price_ugx, quantity, size, flavor)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as unknown as CustomerOrder[]
}

function OrderCard({ order }: { order: CustomerOrder }) {
  const isCancelled = order.status === 'cancelled'
  const currentStep = Math.max(0, statuses.indexOf(order.status))

  return <article className="overflow-hidden rounded-[24px] border border-[#e9ece5] bg-white">
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#edf0ea] px-5 py-4 sm:px-6">
      <div><div className="flex flex-wrap items-center gap-2"><h2 className="font-heading text-base font-semibold text-[#314c35]">Order #{order.id.slice(0, 3).toUpperCase()}</h2><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${isCancelled ? 'bg-[#fff1ed] text-[#9b5140]' : order.status === 'completed' ? 'bg-[#eaf4eb] text-[#4d805d]' : 'bg-[#f3f6ee] text-[#6d8b73]'}`}>{statusText[order.status]}</span></div><p className="mt-1.5 text-[11px] text-[#89978e]">Placed {new Date(order.created_at).toLocaleString('en-UG', { dateStyle: 'medium', timeStyle: 'short' })}</p></div>
      <p className="text-sm font-semibold text-[#314c35]">{currency(order.subtotal_ugx)}</p>
    </div>

    {!isCancelled && <div className="px-5 pt-5 sm:px-6"><ol aria-label={`Order progress: ${statusText[order.status]}`} className="grid grid-cols-5 gap-1">
      {labels.map((label, index) => <li key={label} className="min-w-0 text-center"><span className={`mx-auto grid size-7 place-items-center rounded-full ${index <= currentStep ? 'bg-[#176b3a] text-white' : 'bg-[#eef1eb] text-[#9aa69e]'}`}>{index < currentStep ? <Check size={14} /> : index === currentStep ? <span className="size-2 rounded-full bg-current" /> : <span className="size-1.5 rounded-full bg-current" />}</span><span className={`mt-2 block truncate text-[9px] sm:text-[10px] ${index <= currentStep ? 'font-medium text-[#4d7257]' : 'text-[#a0aaa2]'}`}>{label}</span></li>)}
    </ol></div>}

    <div className="grid gap-5 px-5 py-5 sm:px-6 md:grid-cols-[1fr_230px]">
      <div><h3 className="text-xs font-semibold text-[#5d7165]">Your drinks</h3><ul className="mt-3 grid gap-3">{order.order_items.map((item) => <li key={item.id} className="flex items-center justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-medium text-[#314c35]">{item.quantity} × {item.drink_name}{item.flavor ? " · " + item.flavor : ""}</p><p className="mt-0.5 text-[11px] text-[#89978e]">{item.size ? `${item.size === 'standard' ? 'Standard' : 'Large'} · ` : ''}{currency(item.unit_price_ugx)} each</p></div><p className="shrink-0 text-xs font-medium text-[#506c59]">{currency(item.unit_price_ugx * item.quantity)}</p></li>)}</ul></div>
      <div className="rounded-2xl bg-[#fafbf8] p-4"><div className="flex items-center gap-2 text-xs font-semibold text-[#40574a]"><MapPin size={14} className="text-[#438666]" />Delivery address</div><p className="mt-2 text-xs font-medium text-[#314c35]">{order.delivery_neighborhood} · {order.building_name}</p><p className="mt-1 text-[11px] text-[#89978e]">Floor {order.floor} · Room {order.room_number}</p><p className="mt-2 text-[11px] text-[#71857a]">{order.delivery_phone}</p><div className="mt-3 flex items-center gap-1.5 border-t border-[#e8ece5] pt-3 text-[10px] text-[#71857a]"><ShoppingBag size={12} />{order.payment_method === 'cash' ? 'Cash on delivery' : 'Mobile Money'}<span className="ml-auto inline-flex items-center gap-1 rounded-full bg-[#eaf3e9] px-2 py-1 font-medium text-[#52795b]"><Clock3 size={11} />10–15 min</span></div></div>
    </div>

    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#edf0ea] px-5 py-3 sm:px-6">
      <p className="text-[11px] text-[#89978e]">{isCancelled ? 'This order was cancelled.' : order.status === 'completed' ? 'Thanks for ordering with Immy Drinks.' : 'We’ll keep this status updated as your order progresses.'}</p>
      <a href={`/order-confirmation?order_id=${encodeURIComponent(order.id)}`} className="inline-flex items-center gap-1.5 rounded-full border border-[#e2e9e1] px-3.5 py-2 text-[11px] font-semibold text-[#4b7057] transition hover:bg-[#f2f6f0]">Order details <ArrowRight size={13} /></a>
    </div>
  </article>
}

export default function MyOrdersPage() {
  const accountQuery = useQuery({ queryKey: ['orders-account'], queryFn: fetchAccount, retry: false })
  const account = accountQuery.data
  const ordersQuery = useQuery({
    queryKey: ['my-orders', account?.id],
    queryFn: () => fetchOrders(account!.id),
    enabled: Boolean(account),
    refetchInterval: 30_000,
  })
  const [refreshing, setRefreshing] = useState(false)

  async function refreshOrders() {
    setRefreshing(true)
    await ordersQuery.refetch()
    setRefreshing(false)
  }

  return <div className="min-h-screen bg-[#fffbf4] px-5 pb-32 text-[#26352a] sm:px-8">
    <div className="mx-auto max-w-[1040px]">
      <header className="flex items-center py-5 sm:py-7"><a href="/" className="flex items-center gap-2.5 text-[#2c4934]" aria-label="Immy Drinks home"><img src="/immy-drinks-logo.png" alt="" className="size-11 object-contain" /><span className="font-heading text-lg font-semibold tracking-tight">Immy Drinks</span></a></header>
      <main className="pt-4 sm:pt-8">
        <p className="text-xs font-medium uppercase tracking-[.16em] text-[#83a18d]">Order history</p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3"><div><h1 className="font-heading text-3xl font-semibold tracking-[-.045em] text-[#214b31] sm:text-4xl">My orders</h1><p className="mt-2 text-sm text-[#7e8e84]">Follow each order from preparation through delivery.</p></div>{account && <button type="button" onClick={() => void refreshOrders()} disabled={refreshing || ordersQuery.isFetching} className="inline-flex h-10 items-center gap-2 rounded-full border border-[#e4e9e2] bg-white px-4 text-xs font-medium text-[#587064] transition hover:bg-[#f1f6f1] disabled:opacity-50"><RefreshCw size={14} className={refreshing || ordersQuery.isFetching ? 'animate-spin' : ''} />Refresh</button>}</div>

        {accountQuery.isLoading ? <div className="mt-7 rounded-[24px] border border-[#e9ece5] bg-white p-10 text-center text-sm text-[#899990]">Checking your account…</div>
          : accountQuery.isError ? <div role="alert" className="mt-7 rounded-[24px] border border-[#e9ece5] bg-white p-6 text-sm text-[#9b5140]">{accountQuery.error.message}</div>
            : !account ? <section className="mt-7 rounded-[24px] border border-[#e9ece5] bg-white p-7 sm:p-9"><span className="grid size-12 place-items-center rounded-2xl bg-[#e7f1e8] text-[#438666]"><PackageCheck size={21} /></span><h2 className="mt-4 font-heading text-xl font-semibold text-[#314c35]">Sign in to see your orders</h2><p className="mt-2 max-w-lg text-sm leading-6 text-[#89978e]">Your orders will appear here after you sign in with the account you used at checkout.</p><a href="/signup" className="mt-5 inline-flex rounded-full bg-[#176b3a] px-5 py-3 text-xs font-semibold text-white transition hover:bg-[#12542e]">Sign in</a></section>
              : ordersQuery.isLoading ? <div className="mt-7 rounded-[24px] border border-[#e9ece5] bg-white p-10 text-center text-sm text-[#899990]">Loading your orders…</div>
                : ordersQuery.isError ? <div role="alert" className="mt-7 rounded-[24px] border border-[#e9ece5] bg-white p-6 text-sm text-[#9b5140]">We couldn’t load your orders: {ordersQuery.error.message}</div>
                  : ordersQuery.data?.length ? <div className="mt-7 grid gap-4">{ordersQuery.data.map((order) => <OrderCard key={order.id} order={order} />)}</div>
                    : <section className="mt-7 grid min-h-[300px] place-items-center rounded-[24px] border border-dashed border-[#d9e3da] bg-white/60 px-6 text-center"><div><span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#e7f1e8] text-[#4b8a65]"><PackageCheck size={23} /></span><h2 className="mt-4 font-heading text-lg font-semibold text-[#314c35]">No orders yet</h2><p className="mt-1 text-sm text-[#89978e]">When you place an order, you can track it here.</p><a href="/#menu" className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#176b3a] px-5 py-3 text-xs font-semibold text-white transition hover:bg-[#12542e]">Browse drinks <ArrowRight size={14} /></a></div></section>}
      </main>
      <FloatingNav active="profile" />
    </div>
  </div>
}
