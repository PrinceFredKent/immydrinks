import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, ClipboardList, Home, PackageCheck, ShoppingBag, UserRound } from 'lucide-react'
import { m } from 'motion/react'
import { useCartStore } from '@/lib/cart'
import { fetchDrinks, getDrinkPrice } from '@/lib/drinks'
import { hapticTick } from '@/lib/haptics'
import { useAdminNotifications } from '@/components/AdminNotificationsProvider'
import { supabase } from '@/lib/supabase'

type FloatingNavProps = { active: 'home' | 'bag' | 'orders' | 'profile' | 'admin-orders' | 'admin-notifications' }

export default function FloatingNav({ active }: FloatingNavProps) {
  const { isAdmin, unreadCount } = useAdminNotifications()
  const queryClient = useQueryClient()
  const lines = useCartStore((state) => state.lines)
  const count = lines.reduce((sum, line) => sum + line.quantity, 0)
  const { data: drinks = [] } = useQuery({ queryKey: ['drinks'], queryFn: () => fetchDrinks(), staleTime: 60_000, enabled: count > 0 })
  const subtotal = lines.reduce((sum, line) => {
    const drink = drinks.find((item) => item.id === line.drinkId)
    return sum + (drink ? getDrinkPrice(drink, line.size ?? (drink.has_sizes ? 'standard' : null), line.packaging ?? null) * line.quantity : 0)
  }, 0)
  const orderStateQuery = useQuery({
    queryKey: ['nav-customer-orders'],
    enabled: !isAdmin && Boolean(supabase),
    staleTime: 20_000,
    queryFn: async () => {
      if (!supabase) return { userId: null, activeCount: 0 }
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return { userId: null, activeCount: 0 }
      const { data, error } = await supabase.from('orders').select('id,status').eq('user_id', user.id)
      if (error) throw error
      return { userId: user.id, activeCount: (data ?? []).filter((order) => !['completed', 'cancelled'].includes(order.status)).length }
    },
  })
  useEffect(() => {
    const userId = orderStateQuery.data?.userId
    if (!supabase || isAdmin || !userId) return
    const channel = supabase.channel(`nav-orders:${userId}`).on('postgres_changes', {
      event: '*', schema: 'public', table: 'orders', filter: `user_id=eq.${userId}`,
    }, () => { void queryClient.invalidateQueries({ queryKey: ['nav-customer-orders'] }) }).subscribe((status) => {
      if (status === 'SUBSCRIBED') void queryClient.invalidateQueries({ queryKey: ['nav-customer-orders'] })
    })
    return () => { void supabase?.removeChannel(channel) }
  }, [isAdmin, orderStateQuery.data?.userId, queryClient])
  const hasActiveOrders = (orderStateQuery.data?.activeCount ?? 0) > 0

  const pillTransition = { type: 'spring' as const, stiffness: 420, damping: 32 }

  return <nav aria-label="Main navigation" className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full bg-[#fffdf8]/95 p-1.5 shadow-[0_10px_40px_rgba(34,65,47,.18)] backdrop-blur-xl sm:bottom-6 sm:gap-1.5 sm:p-2">
    <m.a
      whileTap={{ scale: 0.94 }}
      onClick={hapticTick}
      href="/"
      aria-label="Home"
      aria-current={active === 'home' ? 'page' : undefined}
      title="Home"
      className={active === 'home'
        ? 'relative flex h-11 w-[88px] shrink-0 items-center justify-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium text-white'
        : 'relative grid size-11 shrink-0 place-items-center rounded-full text-[#61766a] transition-colors duration-200 hover:bg-[#edf3ee] hover:text-[#176b3a]'}
    >
      {active === 'home' && <m.span layoutId="floating-nav-pill" transition={pillTransition} className="absolute inset-0 -z-10 rounded-full bg-[#176b3a] shadow-sm" />}
      {active === 'home' ? <><Home size={15} /><span>Home</span></> : <Home size={16} />}
    </m.a>
    {isAdmin && (
      <m.a
        whileTap={{ scale: 0.94 }}
        onClick={hapticTick}
        href="/admin/orders"
        aria-label="Admin orders"
        aria-current={active === 'admin-orders' ? 'page' : undefined}
        title="Orders"
        className={active === 'admin-orders'
          ? 'relative flex h-11 w-[88px] shrink-0 items-center justify-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium text-white'
          : 'relative grid size-11 shrink-0 place-items-center rounded-full text-[#61766a] transition-colors duration-200 hover:bg-[#edf3ee] hover:text-[#176b3a]'}
      >
        {active === 'admin-orders' && <m.span layoutId="floating-nav-pill" transition={pillTransition} className="absolute inset-0 -z-10 rounded-full bg-[#176b3a] shadow-sm" />}
        {active === 'admin-orders' ? <><ClipboardList size={15} /><span>Orders</span></> : <ClipboardList size={16} />}
      </m.a>
    )}
    {!isAdmin && (
      <m.a
        whileTap={{ scale: 0.94 }}
        onClick={hapticTick}
        href="/orders"
        aria-label={hasActiveOrders ? 'My orders, you have an order in progress' : 'My orders'}
        aria-current={active === 'orders' ? 'page' : undefined}
        title="My orders"
        className={`relative ${active === 'orders'
          ? 'flex h-11 w-[88px] shrink-0 items-center justify-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium text-white'
          : 'grid size-11 shrink-0 place-items-center rounded-full text-[#61766a] transition-colors duration-200 hover:bg-[#edf3ee] hover:text-[#176b3a]'}`}
      >
        {active === 'orders' && <m.span layoutId="floating-nav-pill" transition={pillTransition} className="absolute inset-0 -z-10 rounded-full bg-[#176b3a] shadow-sm" />}
        {active === 'orders' ? <><PackageCheck size={15} /><span>Orders</span></> : <PackageCheck size={16} />}
        {hasActiveOrders && <span aria-hidden="true" className="absolute right-0 top-0 size-2.5 rounded-full bg-[#e88a21] ring-2 ring-[#fffdf8]" />}
      </m.a>
    )}
    {isAdmin && (
      <m.a
        whileTap={{ scale: 0.94 }}
        onClick={hapticTick}
        href="/admin/notifications"
        aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        aria-current={active === 'admin-notifications' ? 'page' : undefined}
        title="Notifications"
        className={`relative ${active === 'admin-notifications'
          ? 'flex h-11 w-[88px] shrink-0 items-center justify-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium text-white'
          : 'grid size-11 shrink-0 place-items-center rounded-full text-[#61766a] transition-colors duration-200 hover:bg-[#edf3ee] hover:text-[#176b3a]'}`}
      >
        {active === 'admin-notifications' && <m.span layoutId="floating-nav-pill" transition={pillTransition} className="absolute inset-0 -z-10 rounded-full bg-[#176b3a] shadow-sm" />}
        {active === 'admin-notifications' ? <><Bell size={15} /><span>Alerts</span></> : <Bell size={16} />}
        {unreadCount > 0 && <span className={`absolute -right-0.5 -top-0.5 grid min-w-[18px] place-items-center rounded-full px-1 text-[9px] font-bold ${active === 'admin-notifications' ? 'bg-white text-[#176b3a]' : 'bg-[#e88a21] text-white'}`}>{unreadCount > 99 ? '99+' : unreadCount}</span>}
      </m.a>
    )}
    <m.a
      layoutId="cart-preview-bag"
      whileTap={{ scale: 0.94 }}
      onClick={hapticTick}
      href="/cart"
      aria-label={count ? `Bag with ${count} ${count === 1 ? 'drink' : 'drinks'}${subtotal ? `, UGX ${subtotal.toLocaleString('en-UG')}` : ''}` : 'Bag'}
      aria-current={active === 'bag' ? 'page' : undefined}
      title="Bag"
      className={active === 'bag'
        ? 'relative flex h-11 w-[88px] shrink-0 items-center justify-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium text-white'
        : `relative flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#e9f1e8] text-[#176b3a] transition-colors duration-200 hover:bg-[#dcebdd] ${subtotal > 0 ? 'px-3 min-[400px]:px-3.5' : 'w-11'}`}
    >
      {active === 'bag' && <m.span layoutId="floating-nav-pill" transition={pillTransition} className="absolute inset-0 -z-10 rounded-full bg-[#176b3a] shadow-sm" />}
      {active === 'bag' ? <><ShoppingBag size={15} /><span>Bag</span></> : <><ShoppingBag size={17} />{subtotal > 0 && <span className="hidden text-[11px] font-semibold tabular-nums min-[400px]:inline">UGX {subtotal.toLocaleString('en-UG')}</span>}</>}
      {count > 0 && (
        <m.span
          key={count}
          initial={{ scale: 0.7 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 520, damping: 20 }}
          className="absolute -right-0.5 -top-0.5 grid size-[18px] place-items-center rounded-full bg-[#e88a21] text-[9px] font-bold text-white"
        >
          {count}
        </m.span>
      )}
    </m.a>
    <m.a
      whileTap={{ scale: 0.94 }}
      onClick={hapticTick}
      href="/profile"
      aria-label="Profile and settings"
      aria-current={active === 'profile' ? 'page' : undefined}
      title="Profile and settings"
      className={active === 'profile'
        ? 'relative flex h-11 w-[88px] shrink-0 items-center justify-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium text-white'
        : 'relative grid size-11 shrink-0 place-items-center rounded-full text-[#61766a] transition-colors duration-200 hover:bg-[#edf3ee] hover:text-[#176b3a]'}
    >
      {active === 'profile' && <m.span layoutId="floating-nav-pill" transition={pillTransition} className="absolute inset-0 -z-10 rounded-full bg-[#176b3a] shadow-sm" />}
      {active === 'profile' ? <><UserRound size={15} /><span>Profile</span></> : <UserRound size={17} />}
    </m.a>
  </nav>
}
