import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, ArchiveRestore, ArrowRight, ChevronDown, ClipboardList, Clock3, MapPin, PackageCheck, Phone, Search, ShoppingBag, Trash2 } from 'lucide-react'
import FloatingNav from '@/components/FloatingNav'
import ResponsiveSelect from '@/components/ResponsiveSelect'
import AdminNavLinks from '@/components/AdminNavLinks'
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
  dismissed_at: string | null
  order_items: OrderItem[]
}
type AdminAccess = { userId: string | null; email: string; isAdmin: boolean }

const statuses: OrderStatus[] = ['pending', 'confirmed', 'preparing', 'out_for_delivery', 'completed', 'cancelled']
const emptyOrders: AdminOrder[] = []
const currency = (amount: number) => `UGX ${amount.toLocaleString('en-UG')}`
const statusLabel = (status: OrderStatus) => status.replace(/_/g, ' ')

async function fetchAdminAccess(): Promise<AdminAccess> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.auth.getUser()
  if (error) throw error
  const user = data.user
  return {
    userId: user?.id ?? null,
    email: user?.email ?? '',
    isAdmin: user?.app_metadata?.role === 'admin',
  }
}

async function fetchOrders(historyLimit: number): Promise<{ orders: AdminOrder[]; hasMore: boolean }> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const columns = 'id, customer_name, status, payment_method, subtotal_ugx, delivery_phone, delivery_neighborhood, building_name, floor, room_number, created_at, dismissed_at, order_items(id, drink_name, unit_price_ugx, quantity, size, flavor, packaging)'
  const [current, history] = await Promise.all([
    supabase.from('orders').select(columns).neq('status', 'completed').order('created_at', { ascending: false }),
    supabase.from('orders').select(columns).eq('status', 'completed').order('created_at', { ascending: false }).order('id', { ascending: false }).range(0, historyLimit),
  ])
  if (current.error) throw current.error
  if (history.error) throw history.error
  const past = (history.data ?? []) as unknown as AdminOrder[]
  return { orders: [...(current.data ?? []) as unknown as AdminOrder[], ...past.slice(0, historyLimit)], hasMore: past.length > historyLimit }
}

async function setOrderStatus(id: string, status: OrderStatus) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase.from('orders').update({ status }).eq('id', id)
  if (error) throw error
}

async function setOrderDismissed(id: string, dismissed: boolean) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase.from('orders').update({ dismissed_at: dismissed ? new Date().toISOString() : null }).eq('id', id)
  if (error) throw error
}

async function deleteOrder(id: string) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.from('orders').delete().eq('id', id).select('id')
  if (error) throw error
  if (!data?.length) throw new Error('Order could not be deleted. Check the admin order permissions.')
}

export default function AdminOrdersPage() {
  const queryClient = useQueryClient()
  const { markOrderRead } = useAdminNotifications()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all')
  const [orderToCancel, setOrderToCancel] = useState<AdminOrder | null>(null)
  const [orderToDelete, setOrderToDelete] = useState<AdminOrder | null>(null)
  const [showDismissed, setShowDismissed] = useState(false)
  const accessQuery = useQuery({ queryKey: ['admin-access'], queryFn: fetchAdminAccess, retry: false })
  const canManageOrders = accessQuery.data?.isAdmin === true
  const [historyLimit, setHistoryLimit] = useState(50)
  const ordersQuery = useQuery({
    queryKey: ['admin-orders', historyLimit],
    queryFn: () => fetchOrders(historyLimit),
    enabled: canManageOrders,
  })
  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: OrderStatus }) => setOrderStatus(id, status),
    onSuccess: async (_data, variables) => {
      await queryClient.invalidateQueries({ queryKey: ['admin-orders'] })
      void markOrderRead(variables.id).catch(() => {})
    },
  })
  const dismissMutation = useMutation({
    mutationFn: ({ id, dismissed }: { id: string; dismissed: boolean }) => setOrderDismissed(id, dismissed),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['admin-orders'] })
    },
  })
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteOrder(id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-orders'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-notifications'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-notification-count'] }),
      ])
    },
  })
  const orders = ordersQuery.data?.orders ?? emptyOrders
  const filteredOrders = useMemo(() => orders.filter((order) => {
    const searchTarget = [order.customer_name, order.id.slice(0, 8), order.delivery_phone, order.delivery_neighborhood, order.building_name, ...order.order_items.map((item) => item.drink_name)].join(' ').toLowerCase()
    return (statusFilter === 'all' || order.status === statusFilter)
      && (showDismissed || order.status !== 'cancelled' || !order.dismissed_at)
      && searchTarget.includes(search.toLowerCase().trim())
  }), [orders, search, showDismissed, statusFilter])
  const currentOrders = filteredOrders.filter((order) => order.status !== 'completed' && order.status !== 'cancelled')
  const cancelledOrders = filteredOrders.filter((order) => order.status === 'cancelled')
  const completedOrders = filteredOrders.filter((order) => order.status === 'completed')
  const pendingCount = orders.filter((order) => order.status === 'pending').length
  const activeCount = orders.filter((order) => ['confirmed', 'preparing', 'out_for_delivery'].includes(order.status)).length

  return <div className="min-h-screen bg-[#fffbf4] px-5 pb-32 text-[#263d32] sm:px-8">
    <div className="mx-auto max-w-[1180px]">
      <header className="flex flex-wrap items-center justify-between gap-4 py-5 sm:py-7">
        <a href="/" className="flex items-center gap-2.5 text-[#2c4934]" aria-label="Immy Drinks home"><img src="/immy-drinks-logo.png" alt="" className="size-11 object-contain" /><span className="font-heading text-lg font-semibold tracking-tight">Immy Drinks</span><span className="rounded-full bg-[#eef4ee] px-2.5 py-1 text-[10px] font-medium text-[#4a7459]">ADMIN</span></a>
        <AdminNavLinks active="orders" />
      </header>

      <main className="pt-5 sm:pt-8">
        <p className="text-xs font-medium uppercase tracking-[.16em] text-[#83a18d]">Order desk</p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3"><div><h1 className="font-heading text-3xl font-semibold tracking-[-.04em] text-[#214b31] sm:text-4xl">Incoming orders</h1><p className="mt-2 text-sm text-[#7e8e84]">Review customer details and update each order as it moves along.</p></div><span className="inline-flex items-center gap-2 rounded-full bg-[#eaf3e9] px-3 py-2 text-xs font-medium text-[#4b7b58]"><Clock3 size={14} />10–15 min delivery</span></div>

        {accessQuery.isLoading ? <div className="mt-7 rounded-[24px] border border-[#e9ece5] bg-white p-8 text-center text-sm text-[#899990]">Checking administrator access…</div>
          : accessQuery.isError ? <div role="alert" className="mt-7 rounded-[24px] border border-[#f1d9d0] bg-white p-6 text-sm text-[#9b5140]">{accessQuery.error.message}</div>
            : !accessQuery.data?.userId ? <section className="mt-7 rounded-[24px] border border-[#e9ece5] bg-white p-6 sm:p-8"><h2 className="font-heading text-lg font-semibold text-[#314c35]">Sign in to manage orders</h2><p className="mt-2 text-sm leading-6 text-[#89978e]">Use your administrator account to review customer orders.</p><a href="/signup" className="mt-5 inline-flex rounded-full bg-[#176b3a] px-5 py-3 text-xs font-semibold text-white transition hover:bg-[#12542e]">Sign in</a></section>
              : !canManageOrders ? <section className="mt-7 rounded-[24px] border border-[#e9ece5] bg-white p-6 sm:p-8"><span className="grid size-11 place-items-center rounded-2xl bg-[#f4f1e9] text-[#78907d]"><ClipboardList size={19} /></span><h2 className="mt-4 font-heading text-lg font-semibold text-[#314c35]">Administrator access required</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-[#89978e]">This account{accessQuery.data.email ? ` (${accessQuery.data.email})` : ''} isn’t assigned the trusted admin role. Apply <code className="rounded bg-[#f4f6f1] px-1.5 py-0.5">supabase/admin-orders.sql</code> in Supabase, then set <code className="rounded bg-[#f4f6f1] px-1.5 py-0.5">app_metadata.role</code> to <code className="rounded bg-[#f4f6f1] px-1.5 py-0.5">admin</code> for your account and sign in again.</p></section>
                : <>
                  <div className="mt-7 grid grid-cols-3 gap-2 sm:gap-3"><div className="min-w-0 rounded-2xl border border-[#e9ece5] bg-white p-2.5 sm:p-4"><p className="text-[10px] leading-4 text-[#87958c] sm:text-xs">Total orders</p><p className="mt-1 text-xl font-semibold text-[#2c4934] sm:text-2xl">{orders.length}</p></div><div className="min-w-0 rounded-2xl border border-[#e9ece5] bg-white p-2.5 sm:p-4"><p className="text-[10px] leading-4 text-[#87958c] sm:text-xs">Needs review</p><p className="mt-1 text-xl font-semibold text-[#2c4934] sm:text-2xl">{pendingCount}</p></div><div className="min-w-0 rounded-2xl border border-[#e9ece5] bg-white p-2.5 sm:p-4"><p className="text-[10px] leading-4 text-[#87958c] sm:text-xs">In progress</p><p className="mt-1 text-xl font-semibold text-[#2c4934] sm:text-2xl">{activeCount}</p></div></div>

                  <section className="mt-6 overflow-hidden rounded-[24px] border border-[#e9ece5] bg-white">
                    <div className="flex flex-col gap-3 border-b border-[#edf0ea] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"><div><h2 className="font-heading text-base font-semibold text-[#314c35]">Orders</h2><p className="mt-0.5 text-xs text-[#89978e]">{filteredOrders.length} shown</p></div><div className="flex flex-wrap items-center gap-2"><label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full border border-[#e7ebe5] px-3 text-[#93a097] sm:w-52"><Search size={14} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search orders" className="min-w-0 flex-1 bg-transparent text-xs text-[#2c4934] outline-none placeholder:text-[#a4afa8]" /></label><ResponsiveSelect ariaLabel="Filter orders by status" value={statusFilter} onChange={(value) => setStatusFilter(value as 'all' | OrderStatus)} className="h-10 max-w-40 rounded-full border border-[#e7ebe5] bg-white px-3 text-xs text-[#5e7367] outline-none" options={[{ value: 'all', label: 'All statuses' }, ...statuses.map((status) => ({ value: status, label: statusLabel(status) }))]} /><label className="inline-flex h-10 items-center gap-2 rounded-full border border-[#e7ebe5] px-3 text-[11px] text-[#5e7367]"><input type="checkbox" checked={showDismissed} onChange={(event) => setShowDismissed(event.target.checked)} className="accent-[#176b3a]" />Show dismissed</label></div></div>

                    {ordersQuery.isLoading ? <div className="grid min-h-40 place-items-center text-sm text-[#89978e]">Loading orders…</div>
                      : ordersQuery.isError ? <p role="alert" className="m-4 rounded-xl bg-[#fff1ed] px-4 py-3 text-xs text-[#9b5140]">Couldn’t load orders: {ordersQuery.error.message}. Run <code>supabase/admin-orders.sql</code> and confirm this account has the admin role.</p>
                        : filteredOrders.length === 0 ? <div className="grid min-h-56 place-items-center px-6 text-center"><div><span className="mx-auto grid size-12 place-items-center rounded-2xl bg-[#edf4ed] text-[#5b9270]"><PackageCheck size={20} /></span><h3 className="mt-3 text-sm font-semibold text-[#42634f]">{orders.length ? 'No matching orders' : 'No orders yet'}</h3><p className="mt-1 text-xs text-[#899990]">{orders.length ? 'Try another search or status.' : 'New customer orders will appear here.'}</p></div></div>
                          : <><div className="divide-y divide-[#f0f2ed]">{currentOrders.map((order) => <article key={order.id} className="grid gap-4 px-4 py-5 sm:px-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(220px,.8fr)_190px] lg:items-center">
                            <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="text-base font-bold text-[#214b31]">{order.order_items.map((item) => `${item.quantity} × ${item.drink_name}`).join(' · ')}</h3><span className="rounded-full bg-[#f2f6ef] px-2.5 py-1 text-[10px] font-medium capitalize text-[#6d8b73]">{statusLabel(order.status)}</span></div><p className="mt-1 text-sm font-semibold text-[#526b5b]">{order.customer_name}</p><p className="mt-1 text-[10px] text-[#9aa69e]">{new Date(order.created_at).toLocaleString('en-UG', { dateStyle: 'medium', timeStyle: 'short' })}</p><p className="mt-1 text-xs font-medium text-[#71857a]">{order.order_items.map((item) => [item.flavor, item.packaging, item.size && (item.size === 'standard' ? 'Standard' : 'Large'), `Qty ${item.quantity}`].filter(Boolean).join(' · ')).join(' / ')}</p><div className="mt-3 flex items-start gap-2 text-xs text-[#71857a]"><MapPin size={14} className="mt-0.5 shrink-0 text-[#438666]" /><div><p className="font-medium text-[#40574a]">{order.delivery_neighborhood} · {order.building_name}</p><p className="mt-0.5">Floor {order.floor} · Room {order.room_number}</p><a href={`tel:${order.delivery_phone.replace(/[^+\d]/g, '')}`} className="mt-2 inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#cfe2d1] bg-[#eaf4eb] px-3 py-2 text-xs font-bold text-[#176b3a]"><Phone size={15} />Call customer · {order.delivery_phone}</a></div></div></div>
                            <div className="min-w-0"><div className="flex items-center gap-2 text-xs font-semibold text-[#314c35]"><ShoppingBag size={14} className="text-[#438666]" />{currency(order.subtotal_ugx)} · {order.payment_method === 'cash' ? 'Cash' : 'Mobile Money'}</div><ul className="mt-2 grid gap-1 text-[11px] text-[#89978e]">{order.order_items.map((item) => <li key={item.id}>{item.quantity} × {item.drink_name}{item.flavor ? " · " + item.flavor : ""}{item.packaging ? " · " + item.packaging : ""}{item.size ? ` · ${item.size === 'standard' ? 'Standard' : 'Large'}` : ''}</li>)}</ul><a href={`/admin/orders/${order.id}`} onClick={(event) => { event.preventDefault(); window.location.assign(`/admin/orders/${order.id}`) }} className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#28734b] transition hover:text-[#174f35]">View order details <ArrowRight size={13} /></a></div>
                            <div className="grid gap-2"><label className="grid gap-1.5 text-[10px] font-medium uppercase tracking-wide text-[#89978e]">Update status<ResponsiveSelect ariaLabel={`Update status for order ${order.id.slice(0, 3)}`} disabled={statusMutation.isPending} value={order.status} onChange={(status) => status === 'cancelled' ? setOrderToCancel(order) : statusMutation.mutate({ id: order.id, status: status as OrderStatus })} className="h-10 rounded-xl border border-[#e2e9e1] bg-[#fffefa] px-3 text-xs font-medium normal-case tracking-normal text-[#40574a] outline-none focus:border-[#83a98c] disabled:opacity-50" options={statuses.map((status) => ({ value: status, label: statusLabel(status) }))} /></label>{order.status === 'cancelled' && <div className="flex flex-wrap gap-3">{!order.dismissed_at ? <button type="button" disabled={dismissMutation.isPending} onClick={() => dismissMutation.mutate({ id: order.id, dismissed: true })} className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#61766b] hover:underline disabled:opacity-50"><Archive size={13} />Dismiss</button> : <button type="button" disabled={dismissMutation.isPending} onClick={() => dismissMutation.mutate({ id: order.id, dismissed: false })} className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#28734b] hover:underline disabled:opacity-50"><ArchiveRestore size={13} />Restore</button>}<button type="button" onClick={() => setOrderToDelete(order)} className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#9b5140] hover:underline"><Trash2 size={13} />Delete</button></div>}</div>
                          </article>)}</div>
                          {cancelledOrders.length > 0 && <details className="admin-completed-orders group border-t border-[#dfe8df] bg-[#f7faf7]">
                            <summary className="admin-completed-orders-summary flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden sm:px-5">
                              <span className="admin-completed-orders-icon grid size-9 shrink-0 place-items-center rounded-xl bg-[#e4f0e5] text-[#3d8054]"><Archive size={17} /></span>
                              <span className="admin-completed-orders-title text-xs font-semibold text-[#31583c]">Cancelled orders</span>
                              <span className="admin-completed-orders-count rounded-full bg-[#e4f0e5] px-2.5 py-1 text-[10px] font-bold text-[#3d8054]">{cancelledOrders.length}</span>
                              <span className="admin-completed-orders-toggle ml-auto inline-flex items-center gap-1.5 text-[10px] font-semibold text-[#587064]"><span className="group-open:hidden">Show</span><span className="hidden group-open:inline">Hide</span><ChevronDown size={15} className="transition-transform group-open:rotate-180" /></span>
                            </summary>
                            <div className="admin-completed-orders-list divide-y divide-[#e5ede5] border-t border-[#e5ede5]">
                              {cancelledOrders.map((order) => <article key={order.id} className="admin-completed-order-row flex flex-wrap items-center justify-between gap-3 bg-[#f8fbf8] px-4 py-3 sm:px-5">
                                <div>
                                  <h3 className="admin-completed-orders-title text-sm font-bold text-[#31583c]">{order.order_items.map((item) => `${item.quantity} × ${item.drink_name}`).join(' · ')}</h3>
                                  <p className="admin-completed-orders-customer mt-1 text-xs font-semibold text-[#526b5b]">{order.customer_name}</p>
                                  <p className="admin-completed-orders-meta mt-1 text-[10px] text-[#7d9082]">{new Date(order.created_at).toLocaleString('en-UG', { dateStyle: 'medium', timeStyle: 'short' })} · {currency(order.subtotal_ugx)}</p>
                                </div>
                                <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold">
                                  <a href={`/admin/orders/${order.id}`} className="text-[#28734b] hover:underline">Details</a>
                                  <button type="button" disabled={dismissMutation.isPending} onClick={() => dismissMutation.mutate({ id: order.id, dismissed: !order.dismissed_at })} className="text-[#61766b] hover:underline disabled:opacity-50">{order.dismissed_at ? 'Restore' : 'Dismiss'}</button>
                                  <button type="button" onClick={() => setOrderToDelete(order)} className="text-[#9b5140] hover:underline">Delete</button>
                                </div>
                              </article>)}
                            </div>
                          </details>}
                          {completedOrders.length > 0 && <details className="admin-completed-orders group border-t border-[#dfe8df] bg-[#f7faf7]">
                            <summary className="admin-completed-orders-summary flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 text-left [&::-webkit-details-marker]:hidden sm:px-5">
                              <span className="admin-completed-orders-icon grid size-9 shrink-0 place-items-center rounded-xl bg-[#e4f0e5] text-[#3d8054]"><PackageCheck size={17} /></span>
                              <span className="admin-completed-orders-title text-xs font-semibold text-[#31583c]">Completed orders</span>
                              <span className="admin-completed-orders-count rounded-full bg-[#e4f0e5] px-2.5 py-1 text-[10px] font-bold text-[#3d8054]">{completedOrders.length}</span>
                              <span className="admin-completed-orders-toggle ml-auto inline-flex items-center gap-1.5 text-[10px] font-semibold text-[#587064]"><span className="group-open:hidden">Show</span><span className="hidden group-open:inline">Hide</span><ChevronDown size={15} className="transition-transform group-open:rotate-180" /></span>
                            </summary>
                            <div className="admin-completed-orders-list divide-y divide-[#e5ede5] border-t border-[#e5ede5]">{completedOrders.map((order) => <article key={order.id} className="admin-completed-order-row flex flex-wrap items-center justify-between gap-3 border-l-4 border-l-[#7cad87] bg-[#f8fbf8] px-4 py-3 sm:px-5"><div className="flex min-w-0 items-center gap-3"><span className="admin-completed-orders-icon grid size-8 shrink-0 place-items-center rounded-full bg-[#e4f0e5] text-[#3d8054]"><PackageCheck size={16} /></span><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="admin-completed-orders-title text-sm font-bold text-[#31583c]">{order.order_items.map((item) => `${item.quantity} × ${item.drink_name}`).join(' · ')}</h3><span className="admin-completed-orders-count rounded-full bg-[#e4f0e5] px-2 py-0.5 text-[9px] font-bold text-[#3d8054]">Completed</span></div><p className="admin-completed-orders-customer mt-1 text-xs font-semibold text-[#526b5b]">{order.customer_name}</p><p className="admin-completed-orders-meta mt-1 text-[10px] text-[#7d9082]">{new Date(order.created_at).toLocaleString('en-UG', { dateStyle: 'medium', timeStyle: 'short' })} · {order.delivery_neighborhood} · {currency(order.subtotal_ugx)}</p></div></div><div className="flex shrink-0 items-center gap-3"><a href={`/admin/orders/${order.id}`} onClick={(event) => { event.preventDefault(); window.location.assign(`/admin/orders/${order.id}`) }} className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#28734b] transition hover:text-[#174f35]">Details <ArrowRight size={13} /></a><button type="button" onClick={() => setOrderToDelete(order)} className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#9b5140] hover:underline"><Trash2 size={13} />Delete</button></div></article>)}</div>
                          </details>}
                        </>}
                    {ordersQuery.data?.hasMore && <button type="button" disabled={ordersQuery.isFetching} onClick={() => setHistoryLimit((limit) => limit + 50)} className="m-4 rounded-full border px-4 py-2 text-xs">Load more completed orders</button>}
                    {statusMutation.isError && <p role="alert" className="m-4 rounded-xl bg-[#fff1ed] px-4 py-3 text-xs text-[#9b5140]">Couldn’t update the order: {statusMutation.error.message}</p>}
                    {dismissMutation.isError && <p role="alert" className="m-4 rounded-xl bg-[#fff1ed] px-4 py-3 text-xs text-[#9b5140]">Couldn’t dismiss the cancellation: {dismissMutation.error.message}</p>}
                    {deleteMutation.isError && <p role="alert" className="m-4 rounded-xl bg-[#fff1ed] px-4 py-3 text-xs text-[#9b5140]">Couldn’t delete the order: {deleteMutation.error.message}</p>}
                  </section>
                </>}
      </main>
    </div>
    <FloatingNav active="admin-orders" />
    <ConfirmDialog open={Boolean(orderToCancel)} eyebrow="Cancel order" title="Cancel this order?" description={orderToCancel ? `${orderToCancel.customer_name}’s order will be marked as cancelled. The customer will see the updated status.` : ''} confirmLabel="Cancel order" onConfirm={() => { if (orderToCancel) statusMutation.mutate({ id: orderToCancel.id, status: 'cancelled' }) }} onClose={() => setOrderToCancel(null)} />
    <ConfirmDialog open={Boolean(orderToDelete)} eyebrow="Delete order" title="Permanently delete this order?" description={orderToDelete ? `${orderToDelete.customer_name}’s order, its line items and its notification history will be removed. This cannot be undone.` : ''} confirmLabel="Delete order" onConfirm={() => { if (orderToDelete) deleteMutation.mutate(orderToDelete.id) }} onClose={() => setOrderToDelete(null)} />
  </div>
}
