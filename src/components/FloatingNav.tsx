import { Home, ShoppingBag, UserRound } from 'lucide-react'
import { useCartStore } from '@/lib/cart'

type FloatingNavProps = { active: 'home' | 'bag' | 'profile' }

export default function FloatingNav({ active }: FloatingNavProps) {
  const count = useCartStore((state) => state.lines.reduce((sum, line) => sum + line.quantity, 0))

  return <nav aria-label="Main navigation" className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/70 bg-[#fffdf8]/95 p-1.5 shadow-[0_10px_40px_rgba(34,65,47,.18)] backdrop-blur-xl sm:bottom-6 sm:gap-2 sm:p-2">
    <a href="/" aria-label="Home" aria-current={active === 'home' ? 'page' : undefined} title="Home" className={active === 'home' ? 'flex min-w-[126px] items-center justify-center gap-2 rounded-full bg-[#176b3a] px-4 py-3 text-xs font-medium text-white shadow-sm' : 'grid size-11 place-items-center rounded-full text-[#61766a] transition hover:bg-[#edf3ee] hover:text-[#176b3a]'}>{active === 'home' ? <><Home size={16} />Home</> : <Home size={16} />}</a>
    <a href="/cart" aria-label={count ? `Bag with ${count} ${count === 1 ? 'drink' : 'drinks'}` : 'Bag'} aria-current={active === 'bag' ? 'page' : undefined} title="Bag" className={active === 'bag' ? 'relative flex min-w-[126px] items-center justify-center gap-2 rounded-full bg-[#176b3a] px-4 py-3 text-xs font-medium text-white shadow-sm' : 'relative ml-1 grid size-11 place-items-center rounded-full bg-[#e9f1e8] text-[#176b3a] transition hover:bg-[#dcebdd]'}>{active === 'bag' ? <><ShoppingBag size={15} />Bag</> : <ShoppingBag size={17} />}{count > 0 && <span className="absolute -right-0.5 -top-0.5 grid size-[18px] place-items-center rounded-full bg-[#e88a21] text-[9px] font-bold text-white">{count}</span>}</a>
    <a href="/profile" aria-label="Profile and settings" aria-current={active === 'profile' ? 'page' : undefined} title="Profile and settings" className={active === 'profile' ? 'flex min-w-[126px] items-center justify-center gap-2 rounded-full bg-[#176b3a] px-4 py-3 text-xs font-medium text-white shadow-sm' : 'ml-1 grid size-11 place-items-center rounded-full text-[#61766a] transition hover:bg-[#edf3ee] hover:text-[#176b3a]'}>{active === 'profile' ? <><UserRound size={16} />Profile</> : <UserRound size={17} />}</a>
  </nav>
}
