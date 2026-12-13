import { useQuery } from '@tanstack/react-query'
import { Home, ShoppingBag, UserRound } from 'lucide-react'
import { useCartStore } from '@/lib/cart'
import { fetchDrinks, getDrinkPrice } from '@/lib/drinks'

type FloatingNavProps = { active: 'home' | 'bag' | 'profile' }

export default function FloatingNav({ active }: FloatingNavProps) {
  const lines = useCartStore((state) => state.lines)
  const count = lines.reduce((sum, line) => sum + line.quantity, 0)
  const { data: drinks = [] } = useQuery({ queryKey: ['drinks'], queryFn: () => fetchDrinks(), staleTime: 60_000, enabled: count > 0 })
  const subtotal = lines.reduce((sum, line) => {
    const drink = drinks.find((item) => item.id === line.drinkId)
    return sum + (drink ? getDrinkPrice(drink, line.size ?? (drink.has_sizes ? 'standard' : null)) * line.quantity : 0)
  }, 0)

  return <nav aria-label="Main navigation" className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full bg-[#fffdf8]/95 p-1.5 shadow-[0_10px_40px_rgba(34,65,47,.18)] backdrop-blur-xl sm:bottom-6 sm:gap-1.5 sm:p-2">
    <a href="/" aria-label="Home" aria-current={active === 'home' ? 'page' : undefined} title="Home" className={active === 'home' ? 'flex h-11 w-[88px] shrink-0 animate-[nav-active_.24s_ease-out] items-center justify-center gap-1.5 rounded-full bg-[#176b3a] px-2.5 text-[11px] font-medium text-white shadow-sm transition-[width,background-color,color,box-shadow,transform] duration-300 ease-out hover:-translate-y-0.5 hover:shadow-md active:scale-95' : 'grid size-11 shrink-0 place-items-center rounded-full text-[#61766a] transition-[background-color,color,transform] duration-200 hover:-translate-y-0.5 hover:bg-[#edf3ee] hover:text-[#176b3a] active:scale-95'}>{active === 'home' ? <><Home size={15} /><span className="animate-[nav-label_.2s_ease-out]">Home</span></> : <Home size={16} />}</a>
    <a href="/cart" aria-label={count ? `Bag with ${count} ${count === 1 ? 'drink' : 'drinks'}${subtotal ? `, UGX ${subtotal.toLocaleString('en-UG')}` : ''}` : 'Bag'} aria-current={active === 'bag' ? 'page' : undefined} title="Bag" className={active === 'bag' ? 'relative flex h-11 w-[88px] shrink-0 animate-[nav-active_.24s_ease-out] items-center justify-center gap-1.5 rounded-full bg-[#176b3a] px-2.5 text-[11px] font-medium text-white shadow-sm transition-[width,background-color,color,box-shadow,transform] duration-300 ease-out hover:-translate-y-0.5 hover:shadow-md active:scale-95' : `relative flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#e9f1e8] text-[#176b3a] transition-[background-color,color,transform] duration-200 hover:-translate-y-0.5 hover:bg-[#dcebdd] active:scale-95 ${subtotal > 0 ? 'px-3 min-[400px]:px-3.5' : 'w-11'}`}>{active === 'bag' ? <><ShoppingBag size={15} /><span className="animate-[nav-label_.2s_ease-out]">Bag</span></> : <><ShoppingBag size={17} />{subtotal > 0 && <span className="hidden text-[11px] font-semibold tabular-nums min-[400px]:inline">UGX {subtotal.toLocaleString('en-UG')}</span>}</>}{count > 0 && <span className="absolute -right-0.5 -top-0.5 grid size-[18px] place-items-center rounded-full bg-[#e88a21] text-[9px] font-bold text-white">{count}</span>}</a>
    <a href="/profile" aria-label="Profile and settings" aria-current={active === 'profile' ? 'page' : undefined} title="Profile and settings" className={active === 'profile' ? 'flex h-11 w-[88px] shrink-0 animate-[nav-active_.24s_ease-out] items-center justify-center gap-1.5 rounded-full bg-[#176b3a] px-2.5 text-[11px] font-medium text-white shadow-sm transition-[width,background-color,color,box-shadow,transform] duration-300 ease-out hover:-translate-y-0.5 hover:shadow-md active:scale-95' : 'grid size-11 shrink-0 place-items-center rounded-full text-[#61766a] transition-[background-color,color,transform] duration-200 hover:-translate-y-0.5 hover:bg-[#edf3ee] hover:text-[#176b3a] active:scale-95'}>{active === 'profile' ? <><UserRound size={15} /><span className="animate-[nav-label_.2s_ease-out]">Profile</span></> : <UserRound size={17} />}</a>
  </nav>
}
