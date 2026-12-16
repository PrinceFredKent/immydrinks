import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ClipboardList, Minus, Phone, Plus, ShoppingBag, Trash2, X } from 'lucide-react'
import { AnimatePresence, m } from 'motion/react'
import { fetchDrinks, getDrinkImagePath, getDrinkPrice, type DrinkSize } from '@/lib/drinks'
import { useCartStore, type CartLine } from '@/lib/cart'
import { hapticSuccess, hapticTick } from '@/lib/haptics'
import FloatingNav from '@/components/FloatingNav'
import DrinkImage from '@/components/DrinkImage'
import ConfirmDialog from '@/components/ConfirmDialog'
import { useAdminNotifications } from '@/components/AdminNotificationsProvider'
import { fetchStoreSettings } from '@/lib/storeSettings'
import { useStoreOpenNow } from '@/hooks/useStoreOpenNow'

const currency = (amount: number) => `UGX ${amount.toLocaleString('en-UG')}`

export default function CartPage() {
  const [pendingRemoval, setPendingRemoval] = useState<{ kind: 'item'; line: CartLine; name: string } | { kind: 'clear' } | null>(null)
  const [contactSheetOpen, setContactSheetOpen] = useState(false)
  const lines = useCartStore((state) => state.lines)
  const setQuantity = useCartStore((state) => state.setQuantity)
  const remove = useCartStore((state) => state.remove)
  const clear = useCartStore((state) => state.clear)
  const { data: drinks = [], isLoading, isError } = useQuery({ queryKey: ['drinks', 'cart'], queryFn: () => fetchDrinks(true) })
  const { isAdmin } = useAdminNotifications()
  const { data: storeSettings } = useQuery({ queryKey: ['store-settings'], queryFn: fetchStoreSettings, refetchInterval: 60_000 })
  const isStoreOpen = useStoreOpenNow(storeSettings?.weekly_hours)
  const canOrder = isStoreOpen || isAdmin
  const contactNumbers = [
    { provider: 'MTN', number: storeSettings?.mtn_mobile_money ?? '' },
    { provider: 'Airtel', number: storeSettings?.airtel_money ?? '' },
  ].filter((contact) => contact.number.trim())

  const items = useMemo(() => lines.map((line) => ({
    line,
    drink: drinks.find((drink) => drink.id === line.drinkId),
  })).map((item) => ({ ...item, size: item.drink?.has_sizes ? (item.line.size ?? 'standard') as DrinkSize : null, price: item.drink ? getDrinkPrice(item.drink, item.drink.has_sizes ? (item.line.size ?? 'standard') as DrinkSize : null, item.line.packaging ?? null) : 0 })), [drinks, lines])
  const subtotal = items.reduce((sum, item) => sum + item.price * item.line.quantity, 0)
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0)

  function confirmRemoval() {
    if (!pendingRemoval) return
    hapticSuccess()
    if (pendingRemoval.kind === 'clear') clear()
    else remove(pendingRemoval.line.drinkId, pendingRemoval.line.size, pendingRemoval.line.flavor, pendingRemoval.line.packaging)
    setPendingRemoval(null)
  }

  return (
    <div className="min-h-screen bg-[#fffbf4] text-[#26352a]">
      <div className="mx-auto min-h-screen max-w-[1040px] px-5 pb-32 sm:px-8">
        <header className="flex items-center py-5 sm:py-7">
          <a href="/" className="flex items-center gap-2.5 text-[#2c4934]" aria-label="Back to Immy Drinks home"><img src="/immy-drinks-logo.png" alt="" className="size-11 shrink-0 object-contain" /><span className="font-heading text-lg font-semibold tracking-tight">Immy Drinks</span></a>
        </header>

        <main className="pt-5 sm:pt-10">
          <p className="text-xs font-medium uppercase tracking-[.16em] text-[#83a18d]">Your order</p>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-2">
            <h1 className="font-heading text-3xl font-semibold tracking-[-.045em] text-[#214b31] sm:text-4xl">Your bag</h1>
            <div className="flex items-center gap-3 pb-1">
              <a href="/orders" className="inline-flex items-center gap-1.5 rounded-full border border-[#e2e9e1] bg-white px-3 py-2 text-xs font-semibold text-[#4b7057] transition hover:bg-[#f1f6f1]"><ClipboardList size={14} />My orders</a>
              <p className="text-sm text-[#829188]">{itemCount} {itemCount === 1 ? 'item' : 'items'}</p>
              {itemCount > 0 && (
                <button type="button" onClick={() => setPendingRemoval({ kind: 'clear' })} className="text-xs font-medium text-[#9b5140] hover:underline">Clear bag</button>
              )}
            </div>
          </div>

          {isError && <p role="alert" className="mt-5 rounded-2xl bg-[#fff1ed] px-4 py-3 text-sm text-[#9b5140]">We couldn’t load your drink details. Please try again.</p>}
          {isLoading ? <div className="mt-7 rounded-[26px] border border-[#e9ece5] bg-white py-20 text-center text-sm text-[#899990]">Loading your bag…</div>
            : itemCount === 0 ? <section className="mt-7 grid min-h-[340px] place-items-center rounded-[26px] border border-dashed border-[#d9e3da] bg-white/60 px-6 text-center">
              <div><span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#e7f1e8] text-[#4b8a65]"><ShoppingBag size={23} /></span><h2 className="mt-4 font-heading text-lg font-semibold text-[#314c35]">Your bag is waiting for a good drink</h2><p className="mt-1 text-sm text-[#89978e]">Browse the menu and add something you love.</p><a href="/#menu" className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#176b3a] px-5 py-3 text-xs font-semibold text-white transition hover:bg-[#12542e]">Explore the menu <ArrowLeft size={14} className="rotate-180" /></a></div>
            </section> : <div className="mt-7 grid gap-5 lg:grid-cols-[1fr_320px]">
              <section className="overflow-hidden rounded-[26px] border border-[#e9ece5] bg-white">
                <AnimatePresence initial={false}>
                  {items.map(({ line, drink, size, price }) => drink ? <m.article layout="position" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0, overflow: 'hidden' }} transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }} key={`${line.drinkId}-${size ?? 'single'}-${line.flavor ?? ''}-${line.packaging ?? ''}`} className="flex gap-3 border-b border-[#f0f2ed] p-4 last:border-b-0 sm:gap-4 sm:p-5">
                    <div className="grid size-[76px] shrink-0 place-items-center overflow-hidden rounded-2xl bg-[#e7f1e8] text-[#5e9270] sm:size-24">{getDrinkImagePath(drink, line.flavor, size, line.packaging) ? <DrinkImage path={getDrinkImagePath(drink, line.flavor, size, line.packaging)!} alt={line.flavor ? `${drink.name}, ${line.flavor} flavor` : drink.name} className="h-full w-full object-cover" /> : <ShoppingBag size={20} />}</div>
                    <div className="flex min-w-0 flex-1 flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="min-w-0"><p className="truncate font-heading text-sm font-semibold text-[#314c35] sm:text-base">{drink.name}</p><p className="mt-1 truncate text-[11px] text-[#89978e]">{[line.flavor, line.packaging, size ? (size === 'standard' ? 'Standard' : 'Large') : null].filter(Boolean).join(' · ') || drink.category}</p><p className="mt-2 text-xs font-semibold text-[#506c59]">{currency(price)} each</p></div>
                      <div className="flex items-center justify-between gap-4 sm:justify-end"><div className="inline-flex items-center rounded-full border border-[#e6ebe4] p-1"><m.button whileTap={{ scale: 0.88 }} onClick={() => { hapticTick(); if (line.quantity === 1) setPendingRemoval({ kind: 'item', line, name: drink.name }); else setQuantity(line.drinkId, line.quantity - 1, size, line.flavor, line.packaging) }} className="grid size-7 place-items-center rounded-full text-[#657d6d] hover:bg-[#edf3ee]" aria-label={`Remove one ${line.flavor ? `${line.flavor} ` : ''}${drink.name}`}><Minus size={13} /></m.button><span className="min-w-7 text-center text-xs font-semibold text-[#314c35]">{line.quantity}</span><m.button whileTap={{ scale: 0.88 }} disabled={!canOrder} title={!canOrder ? 'The store is closed. You can’t add drinks right now.' : undefined} onClick={() => { hapticTick(); setQuantity(line.drinkId, line.quantity + 1, size, line.flavor, line.packaging) }} className="grid size-7 place-items-center rounded-full text-[#176b3a] hover:bg-[#edf3ee] disabled:cursor-not-allowed disabled:bg-[#eef0ec] disabled:text-[#9aa49d]" aria-label={!canOrder ? 'The store is closed; adding drinks is unavailable' : `Add one ${line.flavor ? `${line.flavor} ` : ''}${drink.name}`}><Plus size={13} /></m.button></div><p className="min-w-20 text-right text-xs font-semibold text-[#314c35]">{currency(price * line.quantity)}</p><button onClick={() => setPendingRemoval({ kind: 'item', line, name: drink.name })} className="grid size-8 place-items-center rounded-full text-[#a18a83] hover:bg-[#fff0ec] hover:text-[#a44f3b]" aria-label={`Remove ${drink.name} from bag`}><Trash2 size={15} /></button></div>
                    </div>
                  </m.article> : <m.article layout="position" exit={{ opacity: 0, height: 0 }} key={`${line.drinkId}-${line.size ?? 'single'}-${line.flavor ?? ''}-${line.packaging ?? ''}`} className="flex items-center justify-between p-4 text-xs text-[#9b5140]"><span>This drink is no longer on the menu.</span><button onClick={() => setPendingRemoval({ kind: 'item', line, name: 'this unavailable drink' })} className="underline">Remove</button></m.article>)}
                </AnimatePresence>
              </section>

              <aside className="h-fit rounded-[26px] border border-[#e9ece5] bg-white p-5 sm:p-6">
                <h2 className="font-heading text-base font-semibold text-[#314c35]">Order summary</h2>
                {!isStoreOpen && <p role="status" className="mt-4 rounded-xl bg-[#f1f2ee] px-3.5 py-3 text-xs leading-5 text-[#68766c]">{isAdmin ? 'Admin preview: the store is closed for customers, but checkout is enabled for you.' : 'The store is closed right now. You can review or remove items, but ordering will be available when we reopen.'}</p>}
                <div className="mt-5 flex justify-between text-xs text-[#7f8f85]"><span>Subtotal</span><span>{currency(subtotal)}</span></div>
                <div className="my-4 border-t border-dashed border-[#e5e9e2]" />
                <div className="flex justify-between text-sm font-semibold text-[#314c35]"><span>Total</span><span>{currency(subtotal)}</span></div>
                <p className="mt-3 text-[11px] leading-5 text-[#94a098]">Delivery details are confirmed during checkout.</p>
                <div className="mt-4 flex items-center gap-2">
                    <a href="/#menu" className="flex h-12 shrink-0 items-center justify-center rounded-full border border-[#dce7dd] px-4 text-xs font-semibold text-[#28734b] transition hover:bg-[#f1f6f1]">Shop more</a>
                    <button type="button" onClick={() => setContactSheetOpen(true)} aria-label="Call the store" title="Call the store" className="grid size-12 shrink-0 place-items-center rounded-full border border-[#dce7dd] text-[#28734b] transition hover:bg-[#f1f6f1]"><Phone size={18} /></button>
                    {canOrder ? <a href="/checkout" className="flex h-12 flex-1 items-center justify-center rounded-full bg-[#176b3a] px-3 text-sm font-semibold text-white transition hover:bg-[#12542e]">Continue to checkout</a> : <button type="button" disabled className="flex h-12 flex-1 cursor-not-allowed items-center justify-center rounded-full bg-[#e5ece4] px-3 text-sm font-semibold text-[#78907d]">Store is closed</button>}
                </div>
              </aside>
            </div>}
        </main>

        <FloatingNav active="bag" />
      </div>
      <ConfirmDialog
        open={Boolean(pendingRemoval)}
        eyebrow="Your bag"
        title={pendingRemoval?.kind === 'clear' ? 'Clear your bag?' : 'Remove this item?'}
        description={pendingRemoval?.kind === 'clear'
          ? 'All drinks will be removed from your bag.'
          : pendingRemoval?.kind === 'item' ? `${pendingRemoval.name} will be removed from your bag.` : ''}
        confirmLabel={pendingRemoval?.kind === 'clear' ? 'Clear bag' : 'Remove item'}
        cancelLabel="Keep it"
        onConfirm={confirmRemoval}
        onClose={() => setPendingRemoval(null)}
      />
      {contactSheetOpen && <div className="store-call-sheet-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setContactSheetOpen(false) }}>
        <section role="dialog" aria-modal="true" aria-labelledby="store-call-sheet-title" className="store-call-sheet-panel">
          <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#dce4dc]" />
          <div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.15em] text-[#83a18d]">Need help?</p><h2 id="store-call-sheet-title" className="mt-1 font-heading text-lg font-semibold text-[#314c35]">Call Immy Drinks</h2><p className="mt-1 text-xs text-[#89978e]">Choose which network number to call.</p></div><button type="button" aria-label="Close contact numbers" onClick={() => setContactSheetOpen(false)} className="grid size-9 shrink-0 place-items-center rounded-full bg-[#f3f5ee] text-[#526b5b]"><X size={17} /></button></div>
          <div className="mt-5 grid gap-2">{contactNumbers.length ? contactNumbers.map(({ provider, number }) => <a key={provider} href={`tel:${number.replace(/[^+\d]/g, '')}`} onClick={() => setContactSheetOpen(false)} className="flex items-center justify-between gap-3 rounded-2xl border border-[#e4e9e2] bg-white px-4 py-3.5 transition hover:bg-[#f6f8f4]"><span><span className="block text-[10px] font-semibold uppercase tracking-wide text-[#83a18d]">{provider}</span><span className="mt-0.5 block text-sm font-semibold text-[#314c35]">{number}</span></span><span className="grid size-10 place-items-center rounded-full bg-[#e7f1e8] text-[#28734b]"><Phone size={17} /></span></a>) : <p className="rounded-2xl bg-[#f7f8f4] px-4 py-4 text-sm text-[#89978e]">Store contact numbers aren’t available right now.</p>}</div>
        </section>
      </div>}
    </div>
  )
}
