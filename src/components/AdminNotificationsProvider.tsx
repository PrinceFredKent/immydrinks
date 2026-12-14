/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, X } from 'lucide-react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

type AdminNotification = {
  id: string
  admin_user_id: string
  order_id: string
  event_type: 'new_order'
  created_at: string
  read_at: string | null
}

type AlertToast = { id: string; orderId: string }
type AdminNotificationsContextValue = {
  adminUserId: string | null
  isAdmin: boolean
  isLive: boolean
  unreadCount: number
  soundEnabled: boolean
  toggleSound: () => Promise<void>
  markRead: (notificationId: string) => Promise<void>
  markAllRead: () => Promise<void>
}

const AdminNotificationsContext = createContext<AdminNotificationsContextValue | null>(null)
const unreadCountKey = (userId: string | null) => ['admin-notification-count', userId] as const
const soundPreferenceKey = 'immy-admin-order-sound'

async function fetchUnreadCount(userId: string): Promise<number> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { count, error } = await supabase.from('admin_notifications')
    .select('id', { count: 'exact', head: true })
    .eq('admin_user_id', userId)
    .is('read_at', null)
  if (error) throw error
  return count ?? 0
}

function OrderToast({ toast, onDismiss, onOpen }: { toast: AlertToast; onDismiss: (id: string) => void; onOpen: (toast: AlertToast) => void }) {
  const [closing, setClosing] = useState(false)
  useEffect(() => {
    const timeout = window.setTimeout(() => setClosing(true), 10_000)
    return () => window.clearTimeout(timeout)
  }, [])
  useEffect(() => {
    if (!closing) return
    const timeout = window.setTimeout(() => onDismiss(toast.id), 240)
    return () => window.clearTimeout(timeout)
  }, [closing, onDismiss, toast.id])

  const open = () => onOpen(toast)
  return <article className={`admin-order-toast pointer-events-auto relative flex items-start rounded-2xl border p-2 pr-12 shadow-[0_16px_48px_rgba(20,43,29,.22)] ${closing ? 'is-closing' : ''}`}>
    <a href={`/admin/orders/${toast.orderId}`} onClick={(event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      open()
    }} className="flex min-w-0 flex-1 items-start gap-3 rounded-xl p-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#438666]">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#e7f1e8] text-[#176b3a]"><Bell size={17} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[10px] font-semibold uppercase tracking-[.14em] text-[#73947d]">New order received</span>
        <span className="mt-1 block text-left text-sm font-semibold text-[#214b31] hover:underline">Open order #{toast.orderId.slice(0, 8).toUpperCase()}</span>
        <span className="mt-0.5 block text-[11px] text-[#71857a]">Tap anywhere to review and update this order.</span>
      </span>
    </a>
    <button type="button" onClick={() => setClosing(true)} aria-label="Dismiss alert" className="absolute right-2 top-2 grid size-8 shrink-0 place-items-center rounded-full text-[#71857a] hover:bg-[#f1f6f1]"><X size={15} /></button>
  </article>
}

export function useAdminNotifications() {
  const context = useContext(AdminNotificationsContext)
  if (!context) throw new Error('useAdminNotifications must be used within AdminNotificationsProvider.')
  return context
}

export default function AdminNotificationsProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [adminUserId, setAdminUserId] = useState<string | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [isLive, setIsLive] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try { return window.localStorage.getItem(soundPreferenceKey) === 'enabled' } catch { return false }
  })
  const [toasts, setToasts] = useState<AlertToast[]>([])
  const audioContext = useRef<AudioContext | null>(null)
  const seenNotificationIds = useRef(new Set<string>())

  useEffect(() => {
    if (!supabase) return
    let active = true
    const client = supabase
    const applySession = (session: Session | null) => {
      if (!active) return
      const user = session?.user
      setAdminUserId(user?.id ?? null)
      setIsAdmin(user?.app_metadata?.role === 'admin')
      seenNotificationIds.current.clear()
      setToasts([])
    }
    const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
      applySession(session)
      if (['SIGNED_IN', 'SIGNED_OUT', 'TOKEN_REFRESHED', 'USER_UPDATED'].includes(event)) {
        queueMicrotask(() => {
          void queryClient.invalidateQueries({ queryKey: ['admin-access'] })
          void queryClient.invalidateQueries({ queryKey: ['catalog-admin-access'] })
          void queryClient.invalidateQueries({ queryKey: ['orders-account'] })
        })
      }
    })
    void client.auth.getSession().then(({ data, error }) => {
      if (error) throw error
      applySession(data.session)
    }).catch(() => {
      if (active) {
        setAdminUserId(null)
        setIsAdmin(false)
      }
    })
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [queryClient])

  const unreadCountQuery = useQuery({
    queryKey: unreadCountKey(isAdmin ? adminUserId : null),
    queryFn: () => fetchUnreadCount(adminUserId!),
    enabled: Boolean(isAdmin && adminUserId),
    staleTime: 0,
  })

  const markRead = useCallback(async (notificationId: string) => {
    if (!supabase || !adminUserId || !isAdmin) throw new Error('Administrator access is required.')
    const { error } = await supabase.from('admin_notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('id', notificationId)
      .eq('admin_user_id', adminUserId)
      .is('read_at', null)
    if (error) throw error
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-notifications', adminUserId] }),
      queryClient.invalidateQueries({ queryKey: unreadCountKey(adminUserId) }),
    ])
  }, [adminUserId, isAdmin, queryClient])

  const markAllRead = useCallback(async () => {
    if (!supabase || !adminUserId || !isAdmin) throw new Error('Administrator access is required.')
    const { error } = await supabase.from('admin_notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('admin_user_id', adminUserId)
      .is('read_at', null)
    if (error) throw error
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-notifications', adminUserId] }),
      queryClient.invalidateQueries({ queryKey: unreadCountKey(adminUserId) }),
    ])
  }, [adminUserId, isAdmin, queryClient])

  const toggleSound = useCallback(async () => {
    if (soundEnabled) {
      setSoundEnabled(false)
      try { window.localStorage.setItem(soundPreferenceKey, 'disabled') } catch { /* preference storage can be unavailable */ }
      if (audioContext.current?.state === 'running') void audioContext.current.suspend().catch(() => {})
      return
    }
    if (typeof AudioContext === 'undefined') return
    const context = audioContext.current ?? new AudioContext()
    audioContext.current = context
    await context.resume()
    const enabled = context.state === 'running'
    setSoundEnabled(enabled)
    if (enabled) {
      try { window.localStorage.setItem(soundPreferenceKey, 'enabled') } catch { /* preference storage can be unavailable */ }
    }
  }, [soundEnabled])

  useEffect(() => {
    if (!soundEnabled || typeof AudioContext === 'undefined') return
    const unlock = () => {
      const context = audioContext.current ?? new AudioContext()
      audioContext.current = context
      if (context.state === 'suspended') void context.resume().catch(() => {})
    }
    window.addEventListener('pointerdown', unlock, { once: true })
    window.addEventListener('keydown', unlock, { once: true })
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [soundEnabled])

  const playAlertSound = useCallback(async () => {
    if (!soundEnabled || typeof AudioContext === 'undefined') return
    try {
      const context = audioContext.current
      if (!context || context.state !== 'running') return
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.value = 880
      gain.gain.setValueAtTime(0.0001, context.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.16, context.currentTime + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.42)
      oscillator.connect(gain)
      gain.connect(context.destination)
      oscillator.start()
      oscillator.stop(context.currentTime + 0.44)
    } catch {
      // The visible order alert remains available if audio is blocked.
    }
  }, [soundEnabled])

  useEffect(() => {
    if (!supabase || !isAdmin || !adminUserId) return
    let active = true
    const channel = supabase.channel(`admin-order-notifications:${adminUserId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'orders',
      }, () => {
        void queryClient.invalidateQueries({ queryKey: ['admin-orders'] })
        void queryClient.invalidateQueries({ queryKey: ['admin-order'] })
      })
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'admin_notifications',
        filter: `admin_user_id=eq.${adminUserId}`,
      }, (payload) => {
        if (payload.eventType === 'INSERT') {
          const notification = payload.new as AdminNotification
          if (seenNotificationIds.current.has(notification.id)) return
          seenNotificationIds.current.add(notification.id)
          setToasts((current) => [...current, { id: notification.id, orderId: notification.order_id }])
          void playAlertSound()
        }
        void queryClient.invalidateQueries({ queryKey: ['admin-notifications', adminUserId] })
        void queryClient.invalidateQueries({ queryKey: unreadCountKey(adminUserId) })
      })
      .subscribe((status) => {
        if (!active) return
        setIsLive(status === 'SUBSCRIBED')
        if (status === 'SUBSCRIBED') {
          void queryClient.invalidateQueries({ queryKey: ['admin-notifications', adminUserId] })
          void queryClient.invalidateQueries({ queryKey: unreadCountKey(adminUserId) })
          void queryClient.invalidateQueries({ queryKey: ['admin-orders'] })
        }
      })
    return () => {
      active = false
      void supabase?.removeChannel(channel)
    }
  }, [adminUserId, isAdmin, playAlertSound, queryClient])

  const dismissToast = useCallback((notificationId: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== notificationId))
  }, [])

  const openToast = useCallback(async (toast: AlertToast) => {
    try {
      await markRead(toast.id)
    } catch {
      // Opening the order must still work if marking the alert read fails.
    }
    window.location.assign(`/admin/orders/${toast.orderId}`)
  }, [markRead])

  const value = useMemo<AdminNotificationsContextValue>(() => ({
    adminUserId,
    isAdmin,
    isLive,
    unreadCount: unreadCountQuery.data ?? 0,
    soundEnabled,
    toggleSound,
    markRead,
    markAllRead,
  }), [adminUserId, isAdmin, isLive, markAllRead, markRead, soundEnabled, toggleSound, unreadCountQuery.data])

  return <AdminNotificationsContext.Provider value={value}>
    {children}
    {isAdmin && <aside aria-label="New order alerts" aria-live="polite" className="pointer-events-none fixed right-4 top-4 z-[100] grid w-[min(92vw,380px)] gap-2 sm:right-6 sm:top-6">
      {toasts.map((toast) => <OrderToast key={toast.id} toast={toast} onDismiss={dismissToast} onOpen={(orderToast) => { void openToast(orderToast) }} />)}
    </aside>}
  </AdminNotificationsContext.Provider>
}
