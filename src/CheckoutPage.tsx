import { useMemo, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CreditCard, Home, MapPin, ShoppingBag, Smartphone } from 'lucide-react'
import { fetchDrinks, getDrinkImagePath, getDrinkPrice, type DrinkSize } from '@/lib/drinks'
import { useCartStore } from '@/lib/cart'
import { fetchStoreSettings } from '@/lib/storeSettings'
import { useStoreOpenNow } from '@/hooks/useStoreOpenNow'
import { useAdminNotifications } from '@/components/AdminNotificationsProvider'
import { supabase } from '@/lib/supabase'
import FloatingNav from '@/components/FloatingNav'
import DrinkImage from '@/components/DrinkImage'
import StreetSelector from '@/components/StreetSelector'

const currency = (amount: number) => `UGX ${amount.toLocaleString('en-UG')}`
type PaymentMethod = 'mobile-money' | 'cash'
type DeliveryProfile = { phone: string; neighborhood: string; building: string; floor: string; room: string }

async function fetchDeliveryProfile(): Promise<DeliveryProfile | null> {
  if (!supabase) return null
  const { data, error } = await supabase.auth.getSession()
  if (error) throw error
  const user = data.session?.user
  if (!user) return null
  const metadata = user.user_metadata ?? {}
  return {
    phone: String(metadata.delivery_phone ?? user.phone ?? ''),
    neighborhood: String(metadata.delivery_neighborhood ?? ''),
    building: String(metadata.building_name ?? ''),
    floor: String(metadata.floor ?? ''),
    room: String(metadata.room_number ?? ''),
  }
}

export default function CheckoutPage() {
  const lines = useCartStore((state) => state.lines)
  const clearCart = useCartStore((state) => state.clear)
  const { data: drinks = [], isLoading, isError } = useQuery({ queryKey: ['drinks', 'checkout'], queryFn: () => fetchDrinks(true) })
  const settingsQuery = useQuery({ queryKey: ['store-settings'], queryFn: fetchStoreSettings, refetchInterval: 60_000 })
  const { isAdmin } = useAdminNotifications()
  const isStoreOpen = useStoreOpenNow(settingsQuery.data?.weekly_hours)
  const settingsReady = settingsQuery.isSuccess && !settingsQuery.isError
  const canOrder = settingsReady && (isStoreOpen || isAdmin)
  const profileQuery = useQuery({ queryKey: ['delivery-profile'], queryFn: fetchDeliveryProfile })
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash')
  const [addressNeighborhood, setAddressNeighborhood] = useState<'Nasser Road' | 'Nkrumah' | ''>('')
  const [editingAddress, setEditingAddress] = useState(false)
  const [addressError, setAddressError] = useState('')
  const [addressSaving, setAddressSaving] = useState(false)
  const [orderSaving, setOrderSaving] = useState(false)
  const [orderError, setOrderError] = useState('')
  const drinkById = useMemo(() => new Map(drinks.map((drink) => [drink.id, drink])), [drinks])
  const items = useMemo(() => lines.map((line) => ({
    line,
    drink: drinkById.get(line.drinkId),
  })).filter((item) => item.drink).map((item) => {
    const size = item.drink!.has_sizes ? (item.line.size ?? 'standard') as DrinkSize : null
    return { ...item, size, price: getDrinkPrice(item.drink!, size, item.line.packaging ?? null) }
  }), [drinkById, lines])
  const subtotal = items.reduce((sum, item) => sum + item.price * item.line.quantity, 0)
  const mobileMoneyAvailable = subtotal >= 5000
  const profile = profileQuery.data
  const hasDeliveryAddress = Boolean(profile?.phone && profile.neighborhood && profile.building && profile.floor && profile.room)

  const selectedNeighborhood = addressNeighborhood || (profile?.neighborhood === 'Nasser Road' || profile?.neighborhood === 'Nkrumah' ? profile.neighborhood : '')

  async function saveDeliveryAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAddressError('')
    if (!supabase) {
      setAddressError('We couldn’t connect to your account. Please refresh and try again.')
      return
    }
    if (!selectedNeighborhood) {
      setAddressError('Choose Nasser Road or Nkrumah for your delivery area.')
      return
    }
    const form = new FormData(event.currentTarget)
    const phone = String(form.get('delivery_phone') ?? '').trim()
    if (!phone) {
      setAddressError('Add a phone number so the courier can reach you.')
      return
    }
    setAddressSaving(true)
    const { data, error } = await supabase.auth.getSession()
    if (error || !data.session?.user) {
      setAddressSaving(false)
      setAddressError('Please sign in again to save your delivery address.')
      return
    }
    const updated = await supabase.auth.updateUser({ data: {
      ...data.session.user.user_metadata,
      delivery_phone: phone,
      delivery_neighborhood: selectedNeighborhood,
      building_name: String(form.get('building') ?? '').trim(),
      floor: String(form.get('floor') ?? '').trim(),
      room_number: String(form.get('room') ?? '').trim(),
    } })
    setAddressSaving(false)
    if (updated.error) {
      setAddressError(updated.error.message)
      return
    }
    await profileQuery.refetch()
    setEditingAddress(false)
  }

  async function placeOrder() {
    setOrderError('')
    if (!settingsReady) {
      setOrderError('Store hours could not be confirmed. Please refresh and try again.')
      return
    }
    if (!canOrder) {
      setOrderError('The store is closed right now. Please come back during store hours to place your order.')
      return
    }
    if (!supabase) {
      setOrderError('Checkout is unavailable because Supabase is not configured.')
      return
    }
    if (!hasDeliveryAddress || !profile) {
      setOrderError('Save your delivery address before placing the order.')
      return
    }
    if (!items.length || items.length !== lines.length) {
      setOrderError('One or more drinks in your bag are no longer available. Please review your bag.')
      return
    }
    if (items.some(({ drink }) => !drink?.is_available)) {
      setOrderError('A drink in your bag is unavailable. Please remove it before ordering.')
      return
    }
    const missingFlavor = items.find(({ line, drink }) => drink?.flavors?.length && (!line.flavor || !drink.flavors.includes(line.flavor)))
    if (missingFlavor) {
      setOrderError(`Choose a flavor for ${missingFlavor.drink?.name ?? 'each flavored drink'} from the menu before placing your order.`)
      return
    }
    const missingPackaging = items.find(({ line, drink }) => drink?.packaging_options?.length && (!line.packaging || !drink.packaging_options.some((option) => option.name === line.packaging)))
    if (missingPackaging) {
      setOrderError(`Choose a bottle option for ${missingPackaging.drink?.name ?? 'each drink'} from the menu before placing your order.`)
      return
    }
    if (paymentMethod === 'mobile-money' && !mobileMoneyAvailable) {
      setOrderError('Mobile Money is available for orders of UGX 5,000 or more.')
      return
    }
    setOrderSaving(true)
    try {
      const { data: orderId, error } = await supabase.rpc('place_order', {
        p_items: items.map(({ line, size }) => ({ drink_id: line.drinkId, quantity: line.quantity, size, flavor: line.flavor ?? null, packaging: line.packaging ?? null })),
        p_payment_method: paymentMethod,
        p_delivery: {
          phone: profile.phone,
          neighborhood: profile.neighborhood,
          building: profile.building,
          floor: profile.floor,
          room: profile.room,
        },
      })
      if (error) throw error
      if (!orderId) throw new Error('We couldn’t confirm the order. Please try again.')
      clearCart()
      window.location.assign(`/order-confirmation?order_id=${encodeURIComponent(orderId)}`)
    } catch (error) {
      setOrderError(error instanceof Error ? error.message : 'We couldn’t place your order. Please try again.')
    } finally {
      setOrderSaving(false)
    }
  }

  return (
    <div className="checkout-page min-h-screen bg-[#fffbf4] text-[#26352a]">
      <div className="mx-auto min-h-screen max-w-[1120px] px-5 pb-32 sm:px-8">
        <header className="flex items-center py-5 sm:py-7">
          <a href="/" className="flex items-center gap-2.5 text-[#2c4934]" aria-label="Back to Immy Drinks home"><img src="/immy-drinks-logo.png" alt="" className="size-11 shrink-0 object-contain" /><span className="font-heading text-lg font-semibold tracking-tight">Immy Drinks</span></a>
        </header>

        <main className="pt-4 sm:pt-8">
          <p className="text-xs font-medium uppercase tracking-[.16em] text-[#83a18d]">Almost there</p>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-2"><h1 className="font-heading text-3xl font-semibold tracking-[-.045em] text-[#214b31] sm:text-4xl">Checkout</h1><p className="pb-1 text-sm text-[#829188]">{items.reduce((sum, item) => sum + item.line.quantity, 0)} {items.reduce((sum, item) => sum + item.line.quantity, 0) === 1 ? 'drink' : 'drinks'}</p></div>

          {isError && <p role="alert" className="mt-5 rounded-2xl bg-[#fff1ed] px-4 py-3 text-sm text-[#9b5140]">We couldn’t load your drink details. Please go back to your bag and try again.</p>}
          {isLoading ? <div className="mt-7 rounded-[26px] border border-[#e9ece5] bg-white py-20 text-center text-sm text-[#899990]">Preparing your checkout…</div>
            : items.length === 0 ? <section className="mt-7 grid min-h-[320px] place-items-center rounded-[26px] border border-dashed border-[#d9e3da] bg-white/60 px-6 text-center"><div><span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#e7f1e8] text-[#4b8a65]"><ShoppingBag size={23} /></span><h2 className="mt-4 font-heading text-lg font-semibold text-[#314c35]">Your bag is empty</h2><p className="mt-1 text-sm text-[#89978e]">Choose a drink before heading to checkout.</p><a href="/#menu" className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#176b3a] px-5 py-3 text-xs font-semibold text-white transition hover:bg-[#12542e]">Explore the menu</a></div></section>
              : <div className="mt-7 grid items-start gap-5 lg:grid-cols-[1fr_350px]">
                <aside className="h-fit lg:col-start-2 lg:row-start-1 rounded-[24px] border border-[#e9ece5] bg-white p-4 sm:p-5 ">
                  <div className="flex items-center justify-between gap-3"><h2 className="font-heading text-base font-semibold text-[#314c35]">Order summary</h2><span className="shrink-0 rounded-full bg-[#f2f6ef] px-3 py-1.5 text-[11px] font-semibold text-[#6d8b73]">10–15 min</span></div>
                  <div className="mt-4 grid gap-3">
                    {items.map(({ line, drink, size, price }) => drink && <div key={`${line.drinkId}-${size ?? 'single'}-${line.flavor ?? ''}-${line.packaging ?? ''}`} className="flex items-center gap-3"><div className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#e7f1e8]">{getDrinkImagePath(drink, line.flavor, size, line.packaging) ? <DrinkImage path={getDrinkImagePath(drink, line.flavor, size, line.packaging)!} alt={line.flavor ? `${drink.name}, ${line.flavor} flavor` : drink.name} className="h-full w-full object-cover" /> : <ShoppingBag size={17} className="text-[#5e9270]" />}</div><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-[#314c35]">{drink.name}</p><p className="mt-0.5 text-[11px] text-[#89978e]">{[line.flavor, line.packaging, size ? (size === 'standard' ? 'Standard' : 'Large') : null, `Qty ${line.quantity}`].filter(Boolean).join(' · ')}</p></div><p className="text-xs font-medium text-[#506c59]">{currency(price * line.quantity)}</p></div>)}
                  </div>
                  <div className="my-4 border-t border-dashed border-[#e5e9e2]" />
                  <div className="flex justify-between text-xs text-[#7f8f85]"><span>Drinks subtotal</span><span>{currency(subtotal)}</span></div>
                  <div className="mt-3 flex justify-between text-xs text-[#7f8f85]"><span>Delivery</span><span className="text-right">Arranged by phone</span></div>
                  <div className="my-4 border-t border-dashed border-[#e5e9e2]" />
                  <div className="flex justify-between text-sm font-semibold text-[#314c35]"><span>Items total</span><span>{currency(subtotal)}</span></div>
                </aside>

                <div className="grid gap-3 lg:col-start-1 lg:row-start-1 lg:row-span-2">
                  <section className="rounded-[24px] border border-[#e9ece5] bg-white p-4 sm:p-5">
                    <div className="mb-3 flex items-center gap-2.5"><span className="grid size-10 place-items-center rounded-2xl bg-[#e7f1e8] text-[#438666]"><MapPin size={18} /></span><div><h2 className="font-heading text-base font-semibold text-[#314c35]">Delivery details</h2><p className="mt-0.5 text-xs text-[#89978e]">Saved to your account for a quicker checkout.</p></div></div>
                    {profileQuery.isLoading ? <p className="text-xs text-[#89978e]">Loading your saved address…</p> : profileQuery.isError ? <p role="alert" className="text-xs text-[#9b5140]">We couldn’t load your delivery details. Please refresh and try again.</p> : hasDeliveryAddress && !editingAddress ? <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[#e9ece5] bg-[#fffefa] p-3"><div><p className="text-sm font-semibold text-[#314c35]">{profile!.neighborhood}</p><p className="mt-1 text-xs text-[#71857a]">{[profile!.building, profile!.floor && `Floor ${profile!.floor}`, profile!.room && `Room ${profile!.room}`].filter(Boolean).join(' · ')}</p><p className="mt-1 text-xs text-[#71857a]">{profile!.phone}</p></div><div className="grid justify-items-end gap-2"><span className="rounded-full bg-[#eaf4eb] px-2.5 py-1 text-[10px] font-medium text-[#4d805d]">Saved address</span><button type="button" onClick={() => { setAddressNeighborhood(profile!.neighborhood as 'Nasser Road' | 'Nkrumah'); setEditingAddress(true); setAddressError('') }} className="text-xs font-semibold text-[#28734b] underline-offset-2 hover:underline">Edit delivery address</button></div></div> : profile ? <form onSubmit={saveDeliveryAddress} className="rounded-2xl border border-[#e9ece5] bg-[#fffefa] p-4"><p className="text-sm font-semibold text-[#314c35]">{hasDeliveryAddress ? 'Update your delivery address' : 'Add your delivery address'}</p><p className="mt-1 text-xs leading-5 text-[#89978e]">{hasDeliveryAddress ? 'Update the details saved to your account.' : 'Your account is ready. Add your address to continue.'}</p><label className="mt-3 flex items-baseline gap-1 text-xs font-medium text-[#5d7165]">Phone number<span className="text-[#d97818]" aria-hidden="true">*</span></label><input name="delivery_phone" type="tel" required defaultValue={profile.phone} placeholder="e.g. 0770 000 000" className="mt-1.5 h-10 w-full rounded-xl border border-[#e2e9e1] bg-white px-3 text-sm text-[#314c35] outline-none placeholder:text-[#a3aea7] focus:border-[#83a98c] focus:ring-2 focus:ring-[#83a98c]/15" /><fieldset className="mt-3"><legend className="mb-1.5 flex items-baseline gap-1 text-xs font-medium text-[#5d7165]">Street<span className="text-[#d97818]" aria-hidden="true">*</span></legend><StreetSelector value={selectedNeighborhood} onChange={setAddressNeighborhood} /></fieldset><div className="mt-3 grid grid-cols-3 gap-2"><label className="min-w-0 text-xs font-medium text-[#5d7165]"><span className="flex items-baseline gap-1">Building<span className="text-[#d97818]" aria-hidden="true">*</span></span><input name="building" required defaultValue={profile.building} placeholder="Building" className="mt-1.5 h-10 w-full min-w-0 rounded-xl border border-[#e2e9e1] bg-white px-2 text-sm text-[#314c35] outline-none placeholder:text-[#a3aea7] focus:border-[#83a98c] focus:ring-2 focus:ring-[#83a98c]/15" /></label><label className="min-w-0 text-xs font-medium text-[#5d7165]"><span className="flex items-baseline gap-1">Floor<span className="text-[#d97818]" aria-hidden="true">*</span></span><input name="floor" required defaultValue={profile.floor} placeholder="Floor" className="mt-1.5 h-10 w-full min-w-0 rounded-xl border border-[#e2e9e1] bg-white px-2 text-sm text-[#314c35] outline-none placeholder:text-[#a3aea7] focus:border-[#83a98c] focus:ring-2 focus:ring-[#83a98c]/15" /></label><label className="min-w-0 text-xs font-medium text-[#5d7165]"><span className="flex items-baseline gap-1">Room<span className="text-[#d97818]" aria-hidden="true">*</span></span><input name="room" required defaultValue={profile.room} placeholder="Room no." className="mt-1.5 h-10 w-full min-w-0 rounded-xl border border-[#e2e9e1] bg-white px-2 text-sm text-[#314c35] outline-none placeholder:text-[#a3aea7] focus:border-[#83a98c] focus:ring-2 focus:ring-[#83a98c]/15" /></label></div>{addressError && <p role="alert" className="mt-3 rounded-lg bg-[#fff1ed] px-3 py-2 text-xs text-[#9b5140]">{addressError}</p>}<div className="mt-4 flex gap-2"><button type="submit" disabled={addressSaving} className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-[#176b3a] px-4 text-xs font-semibold text-white transition hover:bg-[#12542e] disabled:opacity-60">{addressSaving ? 'Saving address…' : hasDeliveryAddress ? 'Update delivery address' : 'Save delivery address'}</button>{editingAddress && <button type="button" onClick={() => { setEditingAddress(false); setAddressError('') }} className="h-10 rounded-full border border-[#e2e9e1] px-4 text-xs font-semibold text-[#526b5b]">Cancel</button>}</div></form> : <div className="rounded-2xl border border-dashed border-[#d9e3da] bg-[#fffefa] p-4"><p className="text-sm font-semibold text-[#314c35]">Sign in to add your delivery address</p><p className="mt-1 text-xs leading-5 text-[#89978e]">Your account keeps your delivery details ready for your next order.</p><a href="/signup" className="mt-3 inline-flex rounded-full bg-[#176b3a] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#12542e]">Sign in or create account</a></div>}
                  </section>

                  <section className="rounded-[24px] border border-[#e9ece5] bg-white p-4 sm:p-5">
                    <div className="mb-3 flex items-center gap-2.5"><span className="grid size-10 place-items-center rounded-2xl bg-[#e7f1e8] text-[#438666]"><CreditCard size={18} /></span><div><h2 className="font-heading text-base font-semibold text-[#314c35]">Payment method</h2><p className="mt-0.5 text-xs text-[#89978e]">Choose how you’d like to pay.</p></div></div>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" disabled={!mobileMoneyAvailable} onClick={() => setPaymentMethod('mobile-money')} aria-pressed={paymentMethod === 'mobile-money'} className={`flex min-w-0 items-center gap-2 rounded-2xl border p-3 text-left transition ${!mobileMoneyAvailable ? 'cursor-not-allowed border-[#eceeea] bg-[#f7f7f4] text-[#a3aaa4]' : paymentMethod === 'mobile-money' ? 'border-[#8ab39a] bg-[#f4f8f1] ring-2 ring-[#8ab39a]/15' : 'border-[#e9ece5] hover:bg-[#fffefa]'}`}><span className={`grid size-8 shrink-0 place-items-center rounded-xl bg-white ${mobileMoneyAvailable ? 'text-[#438666]' : 'text-[#adb4ae]'}`}><Smartphone size={16} /></span><span className="min-w-0"><span className={`block text-xs font-semibold leading-tight sm:text-sm ${mobileMoneyAvailable ? 'text-[#314c35]' : 'text-[#9ca59e]'}`}>Mobile Money</span><span className="mt-1 block text-[9px] leading-tight text-[#89978e] sm:text-[11px]">{mobileMoneyAvailable ? 'MTN or Airtel' : 'From UGX 5,000'}</span></span></button>
                      <button type="button" onClick={() => setPaymentMethod('cash')} aria-pressed={paymentMethod === 'cash'} className={`flex min-w-0 items-center gap-2 rounded-2xl border p-3 text-left transition ${paymentMethod === 'cash' ? 'border-[#8ab39a] bg-[#f4f8f1] ring-2 ring-[#8ab39a]/15' : 'border-[#e9ece5] hover:bg-[#fffefa]'}`}><span className="grid size-8 shrink-0 place-items-center rounded-xl bg-white text-[#438666]"><Home size={16} /></span><span className="min-w-0"><span className="block text-xs font-semibold leading-tight sm:text-sm text-[#314c35]">Cash</span><span className="mt-1 block text-[9px] leading-tight text-[#89978e] sm:text-[11px]">Pay on arrival</span></span></button>
                    </div>
                    {paymentMethod === 'mobile-money' && mobileMoneyAvailable && (
                    <div className={`mt-3 rounded-xl px-3.5 py-3 text-xs leading-5 ${mobileMoneyAvailable ? 'bg-[#f7f8f3] text-[#71857a]' : 'bg-[#f7f7f4] text-[#9aa39c]'}`}>
                      <p className="font-medium">Business payment numbers</p>
                      {settingsQuery.isLoading ? <p className="mt-1">Loading payment numbers…</p> : settingsQuery.isError ? <p className="mt-1">Payment numbers are temporarily unavailable.</p> : settingsQuery.data?.mtn_mobile_money || settingsQuery.data?.airtel_money ? <div className="mt-1 grid gap-1 sm:grid-cols-2">{settingsQuery.data?.mtn_mobile_money && <p className="min-w-0">MTN: <span className="font-semibold">{settingsQuery.data.mtn_mobile_money}</span></p>}{settingsQuery.data?.airtel_money && <p className="min-w-0">Airtel: <span className="font-semibold">{settingsQuery.data.airtel_money}</span></p>}</div> : <p className="mt-1">The business hasn’t added payment numbers yet.</p>}
                      {!mobileMoneyAvailable && <p className="mt-1">Mobile Money is available for orders of UGX 5,000 or more.</p>}
                    </div>
                    )}
                    {!mobileMoneyAvailable && <p className="mt-2 text-xs text-[#71857a]">Mobile Money is available from UGX 5,000.</p>}
                  </section>
                </div>


                <div className="lg:col-start-2 lg:row-start-2">
                  {orderError && <p role="alert" className="mt-4 rounded-xl bg-[#fff1ed] px-3 py-2 text-xs text-[#9b5140]">{orderError}</p>}
                  {items.some(({ drink }) => !drink?.is_available) && <p role="alert" className="mt-4 rounded-xl bg-[#fff1ed] px-3 py-2 text-xs text-[#9b5140]">Your bag contains an unavailable drink. Please review your bag before ordering.</p>}
                  {!settingsReady && <p role="status" className="mt-4 text-xs text-[#68766c]">{settingsQuery.isError ? 'Store hours could not be confirmed. Please refresh and try again.' : 'Checking store hours…'}</p>}
                  {settingsReady && !isStoreOpen && <p role="status" className="mt-4 text-xs text-[#68766c]">{isAdmin ? 'Admin preview: you can place orders while the store is closed.' : 'The store is closed right now. Please come back when we reopen.'}</p>}
                  <button type="button" onClick={() => void placeOrder()} disabled={!canOrder || orderSaving || !hasDeliveryAddress || items.length === 0} className="mt-3 flex h-12 w-full items-center justify-center rounded-full bg-[#176b3a] text-sm font-semibold text-white transition hover:bg-[#12542e] disabled:cursor-not-allowed disabled:bg-[#e5ece4] disabled:text-[#78907d]">
                    {orderSaving ? 'Placing order…' : `Place order · ${currency(subtotal)}`}
                  </button>
                  <div className="mt-2 grid gap-1 text-center text-[10px] leading-4 text-[#74847a]">
                    <p>Your payment method is recorded with the order.</p>
                    <p>You can cancel from My Orders within 3 minutes after placing it. The cancel option closes after 3 minutes or when preparation starts.</p>
                  </div>
                </div>
              </div>}
        </main>

        <FloatingNav active="bag" />

      </div>
    </div>
  )
}
