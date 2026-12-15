import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Clock3, MapPin, PackageCheck, Phone, ShoppingBag } from 'lucide-react'
import FloatingNav from '@/components/FloatingNav'
import AdminNavLinks from '@/components/AdminNavLinks'
import ResponsiveSelect from '@/components/ResponsiveSelect'
import ConfirmDialog from '@/components/ConfirmDialog'
import { useAdminNotifications } from '@/components/AdminNotificationsProvider'
import { supabase } from '@/lib/supabase'

type OrderStatus = 'pending' | 'confirmed' | 'preparing' | 'out_for_delivery' | 'completed' | 'cancelled'
type OrderItem = { id: number; drink_name: string; unit_price_ugx: number; quantity: number; size: 'standard' | 'large' | null; flavor: string | null; packaging: string | null }
type AdminOrder = {
  id: string
  customer_name: string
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

const statuses: OrderStatus[] = ['pending', 'confirmed', 'preparing', 'out_for_delivery', 'completed', 'cancelled']
const progressStatuses: OrderStatus[] = ['pending', 'confirmed', 'preparing', 'out_for_delivery', 'completed']
const statusName = (status: OrderStatus) => ({ pending: 'Received', confirmed: 'Confirmed', preparing: 'Preparing', out_for_delivery: 'On the way', completed: 'Completed', cancelled: 'Cancelled' })[status]
const currency = (amount: number) => `UGX ${amount.toLocaleString('en-UG')}`

async function fetchAdminAccess() {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.auth.getUser()
  if (error) throw error
  const user = data.user
  return { signedIn: Boolean(user), isAdmin: user?.app_metadata?.role === 'admin' }
}

async function fetchOrder(id: string): Promise<AdminOrder> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.from('orders')
    .select('id, customer_name, status, payment_method, subtotal_ugx, delivery_phone, delivery_neighborhood, building_name, floor, room_number, created_at, order_items(id, drink_name, unit_price_ugx, quantity, size, flavor, packaging)')
    .eq('id', id).single()
  if (error) throw error
  return data as unknown as AdminOrder
}

async function updateOrderStatus(id: string, status: OrderStatus) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase.from('orders').update({ status }).eq('id', id)
  if (error) throw error
}

export default function AdminOrderDetailsPage() {
  const [cancelPromptOpen, setCancelPromptOpen] = useState(false)
  const { isAdmin, markOrderRead } = useAdminNotifications()
  const orderId = decodeURIComponent(window.location.pathname.split('/').filter(Boolean).at(-1) ?? '')
  const queryClient = useQueryClient()
  const accessQuery = useQuery({ queryKey: ['admin-access'], queryFn: fetchAdminAccess, retry: false })
  const canManage = accessQuery.data?.isAdmin === true
  const orderQuery = useQuery({ queryKey: ['admin-order', orderId], queryFn: () => fetchOrder(orderId), enabled: canManage && Boolean(orderId), retry: false })
  const statusMutation = useMutation({
    mutationFn: (status: OrderStatus) => updateOrderStatus(orderId, status),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-order', orderId] }),
        queryClient.invalidateQueries({ queryKey: ['admin-orders'] }),
      ])
      void markOrderRead(orderId).catch(() => {})
    },
  })
  const order = orderQuery.data
  const activeStep = order ? progressStatuses.indexOf(order.status) : -1
  const notificationId = new URLSearchParams(window.location.search).get('notification_id')

  useEffect(() => {
    if (!isAdmin) return
    void markOrderRead(orderId).catch(() => {}).finally(() => {
      if (!notificationId) return
      const url = new URL(window.location.href)
      url.searchParams.delete('notification_id')
      window.history.replaceState({}, '', url)
    })
  }, [isAdmin, markOrderRead, notificationId, orderId])

  return <div className="min-h-screen bg-[#fffbf4] px-5 pb-32 text-[#263d32] sm:px-8">
    <div className="mx-auto max-w-[1180px]">
      <header className="flex flex-wrap items-center justify-between gap-4 py-5 sm:py-7">
        <a href="/" className="flex items-center gap-2.5 text-[#2c4934]" aria-label="Immy Drinks home"><img src="/immy-drinks-logo.png" alt="" className="size-11 object-contain" /><span className="font-heading text-lg font-semibold tracking-tight">Immy Drinks</span><span className="rounded-full bg-[#eef4ee] px-2.5 py-1 text-[10px] font-medium text-[#4a7459]">ADMIN</span></a>
        <AdminNavLinks active="orders" />
      </header>

      <main className="mx-auto max-w-[980px] pt-5 sm:pt-8">
        {accessQuery.isLoading ? <section className="rounded-[24px] border border-[#e9ece5] bg-white p-8 text-center text-sm text-[#899990]">Checking administrator access…</section>
          : accessQuery.isError || !canManage ? <section className="rounded-[24px] border border-[#e9ece5] bg-white p-6 sm:p-8"><h1 className="font-heading text-xl font-semibold text-[#214b31]">Administrator access required</h1><p className="mt-2 text-sm leading-6 text-[#89978e]">{accessQuery.isError ? accessQuery.error.message : accessQuery.data?.signedIn ? 'This account does not have the store administrator role.' : 'Sign in with the administrator account to view order details.'}</p><a href={accessQuery.data?.signedIn ? '/profile' : '/signup'} className="mt-5 inline-flex rounded-full bg-[#176b3a] px-5 py-3 text-xs font-semibold text-white">{accessQuery.data?.signedIn ? 'Back to profile' : 'Sign in'}</a></section>
            : orderQuery.isLoading ? <section className="mt-5 rounded-[24px] border border-[#e9ece5] bg-white p-8 text-center text-sm text-[#899990]">Loading order details…</section>
              : orderQuery.isError || !order ? <section role="alert" className="mt-5 rounded-[24px] border border-[#e9ece5] bg-white p-6 sm:p-8"><h1 className="font-heading text-xl font-semibold text-[#214b31]">Order not found</h1><p className="mt-2 text-sm leading-6 text-[#89978e]">{orderQuery.isError ? orderQuery.error.message : 'This order may have been removed.'}</p><a href="/admin/orders" className="mt-5 inline-flex rounded-full bg-[#176b3a] px-5 py-3 text-xs font-semibold text-white">Return to incoming orders</a></section>
                : <>
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-xs font-medium uppercase tracking-[.16em] text-[#83a18d]">Customer order</p><h1 className="mt-2 font-heading text-2xl font-semibold tracking-[-.04em] text-[#214b31] sm:text-3xl">{order.customer_name}</h1><p className="mt-1 text-sm font-medium text-[#657d6d]">Placed {new Date(order.created_at).toLocaleString('en-UG', { dateStyle: 'medium', timeStyle: 'short' })}</p></div><label className="grid gap-1.5 text-[10px] font-medium uppercase tracking-wide text-[#89978e]">Update status<ResponsiveSelect ariaLabel="Update order status" disabled={statusMutation.isPending} value={order.status} onChange={(status) => status === 'cancelled' ? setCancelPromptOpen(true) : statusMutation.mutate(status as OrderStatus)} className="h-11 min-w-48 rounded-xl border border-[#e2e9e1] bg-[#fffefa] px-3 text-sm font-medium normal-case tracking-normal text-[#40574a] outline-none focus:border-[#83a98c] disabled:opacity-50" options={statuses.map((status) => ({ value: status, label: statusName(status) }))} /></label></div>

                  {statusMutation.isError && <p role="alert" className="mt-4 rounded-xl bg-[#fff1ed] px-4 py-3 text-xs text-[#9b5140]">Couldn’t update the order: {statusMutation.error.message}</p>}
                  {statusMutation.isSuccess && <p role="status" className="mt-4 inline-flex items-center gap-2 text-xs font-medium text-[#4f7758]"><Check size={14} />Order status updated.</p>}

                  <section className="mt-6 rounded-[24px] border border-[#e9ece5] bg-white p-5 sm:p-7">
                    <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2"><PackageCheck size={18} className="text-[#438666]" /><h2 className="font-heading text-base font-semibold text-[#314c35]">Order progress</h2></div><span className="rounded-full bg-[#eaf3e9] px-3 py-1.5 text-xs font-semibold capitalize text-[#4b7b58]">{statusName(order.status)}</span></div>
                    {order.status === 'cancelled' ? <p className="admin-order-cancelled mt-5 rounded-xl px-4 py-3 text-sm font-medium">This order was cancelled.</p> : <ol aria-label="Order progress; select a step to update status" className="mt-6 grid grid-cols-5 gap-2">{progressStatuses.map((status, index) => <li key={status} className="flex flex-col items-center gap-2 text-center"><button type="button" onClick={() => statusMutation.mutate(status)} disabled={statusMutation.isPending || order.status === status} aria-label={`Set status to ${statusName(status)}`} aria-current={order.status === status ? 'step' : undefined} className="group flex flex-col items-center gap-2 rounded-lg p-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#438666] disabled:cursor-default"><span className={`grid size-8 place-items-center rounded-full transition ${index <= activeStep ? 'bg-[#176b3a] text-white' : 'bg-[#eff3ee] text-[#93a097]'} ${order.status !== status && !statusMutation.isPending ? 'group-hover:scale-110 group-hover:ring-2 group-hover:ring-[#83a98c]' : ''}`}>{index < activeStep ? <Check size={15} /> : <span className="size-2 rounded-full bg-current" />}</span><span className={`text-[10px] font-medium capitalize sm:text-xs ${index <= activeStep ? 'text-[#42634f]' : 'text-[#9aa69e]'}`}>{statusName(status)}</span></button></li>)}</ol>}
                  </section>

                  <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,.8fr)]">
                    <section className="rounded-[24px] border border-[#e9ece5] bg-white p-5 sm:p-7"><div className="flex items-center gap-2"><ShoppingBag size={17} className="text-[#438666]" /><h2 className="font-heading text-base font-semibold text-[#314c35]">Items ordered</h2></div><div className="mt-5 divide-y divide-[#edf0ea]">{order.order_items.map((item) => <article key={item.id} className="flex items-start justify-between gap-4 py-4 first:pt-0 last:pb-0"><div className="min-w-0"><h3 className="text-lg font-bold text-[#214b31] sm:text-xl">{item.drink_name}</h3><div className="mt-2 flex flex-wrap items-center gap-2">{item.flavor && <span className="rounded-full bg-[#e7f1e8] px-2.5 py-1 text-xs font-semibold text-[#28734b]">{item.flavor}</span>}{item.packaging && <span className="rounded-full bg-[#e7f1e8] px-2.5 py-1 text-xs font-semibold text-[#28734b]">{item.packaging}</span>}{item.size && <span className="rounded-full bg-[#f3f5ee] px-2.5 py-1 text-xs font-medium text-[#526b5b]">{item.size === 'standard' ? 'Standard' : 'Large'}</span>}<span className="rounded-full bg-[#f3f5ee] px-2.5 py-1 text-xs font-semibold text-[#526b5b]">Qty {item.quantity}</span></div><p className="mt-2 text-[11px] text-[#89978e]">{currency(item.unit_price_ugx)} each</p></div><p className="shrink-0 text-sm font-semibold text-[#405c47]">{currency(item.unit_price_ugx * item.quantity)}</p></article>)}</div><div className="mt-5 flex justify-between border-t border-dashed border-[#e5e9e2] pt-4 text-sm font-semibold text-[#314c35]"><span>Items total</span><span>{currency(order.subtotal_ugx)}</span></div></section>

                    <aside className="grid content-start gap-5"><section className="rounded-[24px] border border-[#e9ece5] bg-white p-5 sm:p-6"><div className="flex items-center gap-2"><MapPin size={17} className="text-[#438666]" /><h2 className="font-heading text-base font-semibold text-[#314c35]">Delivery details</h2></div><p className="mt-4 text-sm font-semibold text-[#314c35]">{order.delivery_neighborhood}</p><p className="mt-1 text-xs leading-5 text-[#71857a]">{order.building_name} · Floor {order.floor} · Room {order.room_number}</p><a href={`tel:${order.delivery_phone.replace(/[^+\d]/g, '')}`} className="mt-4 flex min-h-14 w-full items-center gap-3 rounded-2xl border border-[#cfe2d1] bg-[#eaf4eb] px-4 py-3 text-[#176b3a] transition hover:bg-[#dceedd]"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-[#176b3a]"><Phone size={18} /></span><span className="min-w-0"><span className="block text-[10px] font-semibold uppercase tracking-wide text-[#5c8265]">Call customer</span><span className="mt-0.5 block truncate text-base font-bold">{order.delivery_phone}</span></span></a><p className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#f3f5ee] px-3 py-1.5 text-xs font-semibold text-[#526b5b]"><Clock3 size={13} />10–15 min</p></section><section className="rounded-[24px] border border-[#e9ece5] bg-white p-5 sm:p-6"><p className="text-xs font-medium uppercase tracking-[.12em] text-[#83a18d]">Payment</p><h2 className="mt-1 font-heading text-base font-semibold text-[#314c35]">{order.payment_method === 'cash' ? 'Cash' : 'Mobile Money'}</h2><p className="mt-1 text-xs text-[#89978e]">Payment is arranged directly with the customer.</p></section></aside>
                  </div>
                </>}
      </main>
    </div>
    <FloatingNav active="admin-orders" />
    <ConfirmDialog open={cancelPromptOpen} eyebrow="Cancel order" title="Cancel this order?" description="The customer will see that this order was cancelled. This action changes the order status." confirmLabel="Cancel order" onConfirm={() => statusMutation.mutate('cancelled')} onClose={() => setCancelPromptOpen(false)} />
  </div>
}
