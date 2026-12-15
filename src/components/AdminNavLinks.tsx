import { Bell, ClipboardList, CupSoda, Settings } from 'lucide-react'
import { useAdminNotifications } from '@/components/AdminNotificationsProvider'

type AdminSection = 'drinks' | 'orders' | 'notifications' | 'settings'

const links: { id: AdminSection; href: string; label: string; Icon: typeof CupSoda }[] = [
  { id: 'drinks', href: '/admin', label: 'Drinks', Icon: CupSoda },
  { id: 'orders', href: '/admin/orders', label: 'Orders', Icon: ClipboardList },
  { id: 'notifications', href: '/admin/notifications', label: 'Notifications', Icon: Bell },
  { id: 'settings', href: '/admin/settings', label: 'Settings', Icon: Settings },
]

export default function AdminNavLinks({ active }: { active: AdminSection }) {
  const { unreadCount } = useAdminNotifications()
  return <nav aria-label="Admin pages" className="flex flex-wrap gap-2">
    {links.map(({ id, href, label, Icon }) => <a key={id} href={href} onClick={id === 'orders' ? (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      // Reload the admin order desk so Supabase restores the persisted session
      // before its access check runs after leaving an order deep link.
      window.location.assign(href)
    } : undefined} aria-current={active === id ? 'page' : undefined} className={`inline-flex h-10 items-center gap-2 rounded-full border px-3.5 text-xs font-medium transition sm:px-4 ${active === id ? 'border-[#176b3a] bg-[#176b3a] text-white' : 'border-[#e4e9e2] bg-white text-[#587064] hover:bg-[#f1f6f1]'}`}>
      <Icon size={14} />{label}{id === 'notifications' && unreadCount > 0 && <span className={`grid min-w-5 place-items-center rounded-full px-1.5 py-0.5 text-[9px] font-bold ${active === id ? 'bg-white text-[#176b3a]' : 'bg-[#e7f1e8] text-[#176b3a]'}`}>{unreadCount > 99 ? '99+' : unreadCount}</span>}
    </a>)}
  </nav>
}
