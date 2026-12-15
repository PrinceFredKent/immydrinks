import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Bell, BellRing, CheckCheck, ChevronDown, Clock3, Phone, ShoppingBag, Volume2, VolumeX } from 'lucide-react'
import AdminNavLinks from '@/components/AdminNavLinks'
import FloatingNav from '@/components/FloatingNav'
import { useAdminNotifications } from '@/components/AdminNotificationsProvider'
import { supabase } from '@/lib/supabase'

type OrderSnapshot = {
  id: string
  customer_name: string
  status: string
  subtotal_ugx: number
  delivery_phone: string
  delivery_neighborhood: string
  building_name: string
  order_items: { id: number; drink_name: string; quantity: number; flavor: string | null; size: 'standard' | 'large' | null }[]
}
type AdminNotificationRow = {
  id: string
  order_id: string
  event_type: 'new_order'
  created_at: string
  read_at: string | null
  orders: OrderSnapshot | null
}
type NotificationFilter = 'all' | 'unread'

const currency = (amount: number) => `UGX ${amount.toLocaleString('en-UG')}`
const kampalaDateKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Kampala', year: 'numeric', month: '2-digit', day: '2-digit' })
const getDayKey = (date: string | Date) => {
  const parts = Object.fromEntries(kampalaDateKey.formatToParts(new Date(date)).map(({ type, value }) => [type, value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}
const dayLabel = (key: string, todayKey: string, yesterdayKey: string) => {
  if (key === todayKey) return 'Today'
  if (key === yesterdayKey) return 'Yesterday'
  return new Date(`${key}T12:00:00+03:00`).toLocaleDateString('en-UG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

async function fetchNotifications(adminUserId: string): Promise<AdminNotificationRow[]> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.from('admin_notifications')
    .select('id, order_id, event_type, created_at, read_at, orders(id, customer_name, status, subtotal_ugx, delivery_phone, delivery_neighborhood, building_name, order_items(id, drink_name, quantity, flavor, size))')
    .eq('admin_user_id', adminUserId)
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) throw error
  return (data ?? []) as unknown as AdminNotificationRow[]
}

export default function AdminNotificationsPage() {
  const queryClient = useQueryClient()
  const { adminUserId, isAdmin, isLive, unreadCount, soundEnabled, toggleSound, pushEnabled, pushAvailable, togglePush, markOrderRead, markAllRead } = useAdminNotifications()
  const [filter, setFilter] = useState<NotificationFilter>('all')
  const [actionError, setActionError] = useState('')
  const todayKey = getDayKey(new Date())
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  const yesterdayKey = getDayKey(yesterday)
  const [expandedDays, setExpandedDays] = useState<Set<string>>(() => new Set([todayKey]))
  const notificationsQuery = useQuery({
    queryKey: ['admin-notifications', adminUserId],
    queryFn: () => fetchNotifications(adminUserId!),
    enabled: Boolean(adminUserId && isAdmin),
  })
  const visibleNotifications = useMemo(() => {
    const notifications = notificationsQuery.data ?? []
    return filter === 'unread' ? notifications.filter((notification) => !notification.read_at) : notifications
  }, [filter, notificationsQuery.data])
  const notificationGroups = useMemo(() => {
    const groups = new Map<string, AdminNotificationRow[]>()
    for (const notification of visibleNotifications) {
      const key = getDayKey(notification.created_at)
      groups.set(key, [...(groups.get(key) ?? []), notification])
    }
    return [...groups.entries()].map(([key, items]) => ({ key, items }))
  }, [visibleNotifications])

  function toggleDay(key: string, isOpen: boolean) {
    setExpandedDays((current) => {
      const next = new Set(current)
      if (isOpen) next.add(key)
      else next.delete(key)
      return next
    })
  }

  async function openOrder(notification: AdminNotificationRow) {
    try {
      await markOrderRead(notification.order_id)
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not update the notification.')
    }
    window.location.assign(`/admin/orders/${notification.order_id}`)
  }

  async function readAll() {
    setActionError('')
    try {
      await markAllRead()
      await queryClient.invalidateQueries({ queryKey: ['admin-notifications', adminUserId] })
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not mark notifications as read.')
    }
  }

  return <div className="admin-notifications-page min-h-screen bg-[#fffbf4] px-5 pb-32 text-[#263d32] sm:px-8">
    <div className="mx-auto max-w-[1180px]">
      <header className="flex flex-wrap items-center justify-between gap-4 py-5 sm:py-7">
        <a href="/" className="flex items-center gap-2.5 text-[#2c4934]" aria-label="Immy Drinks home"><img src="/immy-drinks-logo.png" alt="" className="size-11 object-contain" /><span className="font-heading text-lg font-semibold tracking-tight">Immy Drinks</span><span className="rounded-full bg-[#eef4ee] px-2.5 py-1 text-[10px] font-medium text-[#4a7459]">ADMIN</span></a>
        <AdminNavLinks active="notifications" />
      </header>

      <main className="pt-5 sm:pt-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><p className="text-xs font-medium uppercase tracking-[.16em] text-[#83a18d]">Order desk</p><h1 className="mt-2 font-heading text-3xl font-semibold tracking-[-.04em] text-[#214b31] sm:text-4xl">Notifications</h1><p className="mt-2 text-sm text-[#7e8e84]">New orders for your admin account, linked directly to order details.</p></div>
          <div className="flex flex-wrap items-center gap-2">
            <span role="status" className={`inline-flex h-9 items-center gap-2 rounded-full px-3 text-[11px] font-medium ${isLive ? 'bg-[#eaf3e9] text-[#4b7b58]' : 'bg-[#f3f5ee] text-[#7e8e84]'}`}><span className={`size-1.5 rounded-full ${isLive ? 'bg-[#438666]' : 'bg-[#a2ada6]'}`} />{isLive ? 'Live' : 'Reconnecting'}</span>
          <button type="button" onClick={() => { void toggleSound().catch(() => setActionError('Sound could not be enabled in this browser. Visual alerts will still appear.')) }} aria-pressed={soundEnabled} className="admin-control inline-flex h-9 items-center gap-2 rounded-full border border-[#e4e9e2] bg-white px-3 text-[11px] font-medium text-[#587064] transition hover:bg-[#f1f6f1]">{soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}{soundEnabled ? 'Sound enabled' : 'Enable order sound'}</button>
            <button type="button" disabled={!pushAvailable} onClick={() => { void togglePush().catch((error) => setActionError(error instanceof Error ? error.message : 'Could not update push notifications.')) }} aria-pressed={pushEnabled} title={pushAvailable ? 'Receive system notifications when new orders arrive, including while the app is closed' : 'Push is unavailable until the site VAPID key is configured and this browser supports push'} className="admin-control inline-flex h-9 items-center gap-2 rounded-full border border-[#e4e9e2] bg-white px-3 text-[11px] font-medium text-[#587064] transition hover:bg-[#f1f6f1] disabled:cursor-not-allowed disabled:opacity-60">{pushEnabled ? <BellRing size={14} /> : <Bell size={14} />}{pushEnabled ? 'Push enabled' : 'Enable push alerts'}</button>
            <button type="button" onClick={() => void readAll()} disabled={!unreadCount} className="inline-flex h-9 items-center gap-2 rounded-full border border-[#e4e9e2] bg-white px-3 text-[11px] font-medium text-[#587064] transition hover:bg-[#f1f6f1] disabled:cursor-not-allowed disabled:opacity-50"><CheckCheck size={14} />Mark all read</button>
          </div>
        </div>

        {!isAdmin && <section className="mt-7 rounded-[24px] border border-[#e9ece5] bg-white p-6 text-sm text-[#71857a]">Administrator access is required to view notifications.</section>}
        {actionError && <p role="alert" className="admin-alert-message mt-4 rounded-xl bg-[#fff1ed] px-4 py-3 text-xs text-[#9b5140]">{actionError}</p>}

        {isAdmin && <section className="admin-notifications-panel mt-7 overflow-hidden rounded-[24px] border border-[#e9ece5] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#edf0ea] px-4 py-4 sm:px-5">
            <div><h2 className="font-heading text-base font-semibold text-[#314c35]">Order alerts</h2><p className="mt-0.5 text-xs text-[#89978e]">{unreadCount} unread · latest 100 notifications</p></div>
            <div className="flex gap-1 rounded-full border border-[#e8ece5] bg-[#fafbf8] p-1" role="group" aria-label="Filter notifications">
              {(['all', 'unread'] as const).map((value) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)} className={`rounded-full px-3 py-2 text-[11px] font-medium capitalize transition ${filter === value ? 'bg-[#176b3a] text-white' : 'text-[#62766b] hover:bg-white'}`}>{value}</button>)}
            </div>
          </div>
          {notificationsQuery.isLoading ? <div className="grid min-h-48 place-items-center text-sm text-[#89978e]">Loading notifications…</div>
            : notificationsQuery.isError ? <p role="alert" className="admin-alert-message m-4 rounded-xl bg-[#fff1ed] px-4 py-3 text-xs text-[#9b5140]">Couldn’t load notifications: {notificationsQuery.error.message}. Apply <code>supabase/realtime-admin-notifications.sql</code> and check this account’s admin role.</p>
              : visibleNotifications.length === 0 ? <div className="grid min-h-56 place-items-center px-6 text-center"><div><span className="mx-auto grid size-12 place-items-center rounded-2xl bg-[#edf4ed] text-[#5b9270]"><Bell size={20} /></span><h3 className="mt-3 text-sm font-semibold text-[#42634f]">{filter === 'unread' ? 'You’re all caught up' : 'No notifications yet'}</h3><p className="mt-1 text-xs text-[#899990]">New orders will appear here as soon as they’re placed.</p></div></div>
                : <div className="admin-notification-days">{notificationGroups.map(({ key, items }) => {
                  const unreadInGroup = items.filter((notification) => !notification.read_at).length
                  return <details key={key} open={expandedDays.has(key)} onToggle={(event) => toggleDay(key, event.currentTarget.open)} className="admin-notification-day group border-b border-[#edf0ea] last:border-b-0">
                    <summary className="admin-notification-day-summary flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-4 transition-colors sm:px-5">
                      <span className="min-w-0"><span className="block text-sm font-semibold">{dayLabel(key, todayKey, yesterdayKey)}</span><span className="mt-0.5 block text-[11px]">{items.length} {items.length === 1 ? 'order' : 'orders'}{unreadInGroup ? ` · ${unreadInGroup} unread` : ''}</span></span>
                      <ChevronDown size={16} className="shrink-0 transition-transform duration-200 group-open:rotate-180" />
                    </summary>
                    <div className="divide-y divide-[#f0f2ed]">
                    {items.map((notification) => {
                  const order = notification.orders
                  return <article key={notification.id} data-unread={!notification.read_at} className={`admin-notification-row flex flex-col gap-3 px-4 py-5 transition sm:flex-row sm:items-start sm:justify-between sm:px-5 ${notification.read_at ? 'bg-white' : 'bg-[#f7fbf6]'}`}>
                    <div className="flex min-w-0 gap-3">
                      <span className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl ${notification.read_at ? 'bg-[#f2f6ef] text-[#7e9785]' : 'bg-[#e7f1e8] text-[#176b3a]'}`}><ShoppingBag size={16} /></span>
                      <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-heading text-base font-bold text-[#214b31]">{order?.order_items?.length ? order.order_items.map((item) => `${item.quantity} × ${item.drink_name}`).join(' · ') : 'New order'}</h3>{!notification.read_at && <span className="rounded-full bg-[#e2f0e3] px-2 py-0.5 text-[9px] font-semibold text-[#28734b]">Unread</span>}</div>
                        {order && <p className="mt-1 text-sm font-semibold text-[#526b5b]">Customer: {order.customer_name}</p>}
                        {order?.order_items?.length ? <p className="mt-1 text-xs font-medium text-[#71857a]">{order.order_items.map((item) => [item.flavor, item.size && (item.size === 'standard' ? 'Standard' : 'Large')].filter(Boolean).join(' · ')).filter(Boolean).join(' / ')}</p> : null}
                        <p className="mt-1 text-xs text-[#71857a]">{order ? `${order.delivery_neighborhood} · ${order.building_name} · ${currency(order.subtotal_ugx)}` : 'Order details are unavailable.'}</p>
                        {order?.delivery_phone && <a href={`tel:${order.delivery_phone.replace(/[^+\d]/g, '')}`} className="mt-2 inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#cfe2d1] bg-[#eaf4eb] px-3 py-2 text-xs font-semibold text-[#176b3a]"><Phone size={15} />Call {order.customer_name}: {order.delivery_phone}</a>}
                        <p className="mt-2 inline-flex items-center gap-1.5 text-[10px] text-[#9aa69e]"><Clock3 size={12} />{new Date(notification.created_at).toLocaleString('en-UG', { dateStyle: 'medium', timeStyle: 'short' })}</p>
                      </div>
                    </div>
                    <button type="button" onClick={() => void openOrder(notification)} className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 self-end rounded-full bg-[#176b3a] px-4 text-[11px] font-semibold text-white transition hover:bg-[#12542e] sm:self-center">View order <ArrowRight size={13} /></button>
                  </article>
                    })}
                    </div>
                  </details>
                })}</div>}
        </section>}
      </main>
    </div>
    <FloatingNav active="admin-notifications" />
  </div>
}
