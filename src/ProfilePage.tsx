import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Check, Heart, LogOut, MapPin, PackageCheck, ShieldCheck, ShoppingBag, Trash2, UserRound } from 'lucide-react'
import FloatingNav from '@/components/FloatingNav'
import { useCartStore } from '@/lib/cart'
import { supabase } from '@/lib/supabase'
import StreetSelector from '@/components/StreetSelector'
import ThemePreferenceControl from '@/components/ThemePreferenceControl'

const deleteReasons = [
  'Taking a break',
  'Too few drinks',
  'Delivery issues',
  'Privacy concerns',
  'Other',
] as const

type Profile = {
  id: string
  email: string
  username: string
  phone: string
  neighborhood: string
  building: string
  floor: string
  room: string
  favoriteCount: number
  isAdmin: boolean
}

const inputClass = 'h-11 w-full rounded-xl border border-[#e2e8e0] bg-[#fffefa] px-3 text-sm text-[#2c4934] outline-none placeholder:text-[#a3aea7] focus:border-[#81ae8d] focus:ring-2 focus:ring-[#81ae8d]/15'

async function fetchProfile(): Promise<Profile | null> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.auth.getSession()
  if (error) throw error
  const user = data.session?.user
  if (!user) return null
  const metadata = user.user_metadata ?? {}
  return {
    id: user.id,
    email: user.email ?? '',
    username: String(metadata.username ?? ''),
    phone: String(metadata.delivery_phone ?? user.phone ?? ''),
    neighborhood: String(metadata.delivery_neighborhood ?? ''),
    building: String(metadata.building_name ?? ''),
    floor: String(metadata.floor ?? ''),
    room: String(metadata.room_number ?? ''),
    favoriteCount: Array.isArray(metadata.favorite_drink_ids) ? metadata.favorite_drink_ids.length : 0,
    isAdmin: user.app_metadata?.role === 'admin',
  }
}

export default function ProfilePage() {
  const queryClient = useQueryClient()
  const profileQuery = useQuery({ queryKey: ['account-profile'], queryFn: fetchProfile, retry: false })
  const profile = profileQuery.data
  const [username, setUsername] = useState<string | null>(null)
  const [phone, setPhone] = useState<string | null>(null)
  const [neighborhood, setNeighborhood] = useState<string | null>(null)
  const [building, setBuilding] = useState<string | null>(null)
  const [floor, setFloor] = useState<string | null>(null)
  const [room, setRoom] = useState<string | null>(null)
  const [saveMessage, setSaveMessage] = useState('')
  const [saveError, setSaveError] = useState('')
  const [signOutError, setSignOutError] = useState('')
  const [signingOut, setSigningOut] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [passwordMessage, setPasswordMessage] = useState('')
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [deleteStep, setDeleteStep] = useState<1 | 2>(1)
  const [deleteReason, setDeleteReason] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const cartCount = useCartStore((state) => state.lines.reduce((total, line) => total + line.quantity, 0))

  const orderCountQuery = useQuery({
    queryKey: ['account-order-count', profile?.id],
    enabled: Boolean(supabase && profile?.id),
    queryFn: async () => {
      if (!supabase || !profile?.id) return 0
      const { count, error } = await supabase
        .from('orders')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', profile.id)
      if (error) throw error
      return count ?? 0
    },
    retry: false,
  })

  const activeUnancellableOrdersQuery = useQuery({
    queryKey: ['account-blocking-orders', profile?.id],
    enabled: Boolean(supabase && profile?.id),
    queryFn: async () => {
      if (!supabase || !profile?.id) return []
      const { data, error } = await supabase
        .from('orders')
        .select('id, status')
        .eq('user_id', profile.id)
        .in('status', ['preparing', 'out_for_delivery'])
      if (error) throw error
      return data ?? []
    },
    retry: false,
  })
  const hasBlockingOrders = (activeUnancellableOrdersQuery.data?.length ?? 0) > 0

  const deleteAccountMutation = useMutation({
    mutationFn: async () => {
      if (!supabase || !profile) throw new Error('Sign in again before deleting your account.')
      const { data: blockingOrders, error: checkError } = await supabase
        .from('orders')
        .select('id, status')
        .eq('user_id', profile.id)
        .in('status', ['preparing', 'out_for_delivery'])
      if (checkError) throw checkError
      if (blockingOrders && blockingOrders.length > 0) {
        throw new Error('You cannot delete your account while you have an order being prepared or out for delivery. Please wait until your order is completed.')
      }
      const { data, error } = await supabase.functions.invoke('delete-account', {
        body: { confirm: true, reason: deleteReason || null },
      })
      if (error) {
        const context = (error as { context?: Response }).context
        if (context) {
          try {
            const payload = await context.json() as { error?: string }
            if (payload?.error) throw new Error(payload.error)
          } catch (parseError) {
            if (parseError instanceof Error && parseError !== error) throw parseError
          }
        }
        throw error
      }
      if (data?.error) throw new Error(String(data.error))
    },
    onSuccess: async () => {
      useCartStore.getState().resetAfterSignOut()
      queryClient.clear()
      if (supabase) await supabase.auth.signOut({ scope: 'local' })
      window.location.replace('/signup')
    },
    onError: (error) => {
      setDeleteError(error.message)
      void activeUnancellableOrdersQuery.refetch()
    },
  })

  const saveMutation = useMutation({
    mutationFn: async (values: { username: string; phone: string; neighborhood: string; building: string; floor: string; room: string }) => {
      if (!supabase || !profile) throw new Error('Sign in again before saving your profile.')
      const { data, error } = await supabase.auth.getSession()
      if (error) throw error
      const user = data.session?.user
      if (!user) throw new Error('Your session expired. Sign in again and retry.')
      const updated = await supabase.auth.updateUser({ data: {
        ...user.user_metadata,
        username: values.username.trim(),
        delivery_phone: values.phone.trim(),
        delivery_neighborhood: values.neighborhood || null,
        building_name: values.building.trim() || null,
        floor: values.floor.trim() || null,
        room_number: values.room.trim() || null,
      } })
      if (updated.error) throw updated.error
      return updated.data
    },
    onSuccess: async () => {
      setSaveMessage('Your profile has been saved.')
      setSaveError('')
      await queryClient.invalidateQueries({ queryKey: ['account-profile'] })
      await queryClient.invalidateQueries({ queryKey: ['delivery-profile'] })
      await profileQuery.refetch()
    },
    onError: (error) => { setSaveError(error.message); setSaveMessage('') },
  })

  const passwordMutation = useMutation({
    mutationFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      if (newPassword.length < 8) throw new Error('Use at least 8 characters for your password.')
      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) throw error
    },
    onSuccess: () => { setNewPassword(''); setPasswordMessage('Your password has been updated.') },
  })

  function submitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaveError('')
    setSaveMessage('')
    const currentNeighborhood = neighborhood ?? profile?.neighborhood ?? ''
    const currentBuilding = building ?? profile?.building ?? ''
    const currentFloor = floor ?? profile?.floor ?? ''
    const currentRoom = room ?? profile?.room ?? ''
    const addressStarted = Boolean(currentNeighborhood || currentBuilding.trim() || currentFloor.trim() || currentRoom.trim())
    if (addressStarted && (!currentNeighborhood || !currentBuilding.trim() || !currentFloor.trim() || !currentRoom.trim())) {
      setSaveError('To save an address, choose a street and complete the building, floor, and room fields.')
      return
    }
    saveMutation.mutate({
      username: username ?? profile?.username ?? '',
      phone: phone ?? profile?.phone ?? '',
      neighborhood: currentNeighborhood,
      building: currentBuilding,
      floor: currentFloor,
      room: currentRoom,
    })
  }

  function requestDeleteAccount() {
    setDeleteError('')
    if (hasBlockingOrders) {
      setDeleteError('You cannot delete your account while you have an order being prepared or out for delivery. Please wait until your order is completed.')
      return
    }
    setDeleteStep(1)
    setDeleteReason('')
    setDeleteDialogOpen(true)
  }

  useEffect(() => {
    if (!deleteDialogOpen) return
    const previousOverflow = document.body.style.overflow
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDeleteDialogOpen(false)
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [deleteDialogOpen])

  async function signOut() {
    setSignOutError('')
    if (!supabase) {
      setSignOutError('Supabase is not configured. Refresh the app and try again.')
      return
    }
    setSigningOut(true)
    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' })
      if (error) throw error
      useCartStore.getState().resetAfterSignOut()
      queryClient.clear()
      window.location.replace('/signup')
    } catch (error) {
      setSignOutError(error instanceof Error ? error.message : 'Could not sign out. Please try again.')
      setSigningOut(false)
    }
  }

  return <div className="min-h-screen bg-[#fffbf4] px-5 pb-32 text-[#26352a] sm:px-8">
    <div className="mx-auto max-w-[1040px]">
      <header className="flex items-center py-5 sm:py-7">
        <a href="/" className="flex items-center gap-2.5 text-[#2c4934]" aria-label="Immy Drinks home"><img src="/immy-drinks-logo.png" alt="" className="size-11 object-contain" /><span className="font-heading text-lg font-semibold tracking-tight">Immy Drinks</span></a>
      </header>

      <main className="pt-4 sm:pt-8">
        <p className="text-xs font-medium uppercase tracking-[.16em] text-[#83a18d]">Your account</p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3"><div><h1 className="font-heading text-3xl font-semibold tracking-[-.045em] text-[#214b31] sm:text-4xl">Profile &amp; settings</h1><p className="mt-2 text-sm text-[#7e8e84]">Keep your contact and delivery details up to date.</p></div>{profile?.isAdmin && <span className="rounded-full bg-[#eaf3e9] px-3 py-1.5 text-[11px] font-semibold text-[#4b7b58]">Administrator</span>}</div>

        {profileQuery.isLoading ? <div className="mt-7 rounded-[26px] border border-[#e9ece5] bg-white p-10 text-center text-sm text-[#899990]">Loading your profile…</div>
          : profileQuery.isError ? <section role="alert" className="mt-7 rounded-[26px] border border-[#e9ece5] bg-white p-7"><h2 className="font-heading text-lg font-semibold text-[#314c35]">Couldn’t load your account</h2><p className="mt-2 text-sm text-[#89978e]">{profileQuery.error.message}</p><a href="/signup" className="mt-4 inline-flex rounded-full bg-[#176b3a] px-4 py-2.5 text-xs font-semibold text-white">Sign in</a></section>
            : !profile ? <section className="mt-7 rounded-[26px] border border-[#e9ece5] bg-white p-7 sm:p-9"><span className="grid size-12 place-items-center rounded-2xl bg-[#e7f1e8] text-[#438666]"><UserRound size={20} /></span><h2 className="mt-4 font-heading text-xl font-semibold text-[#314c35]">Sign in to manage your profile</h2><p className="mt-2 max-w-lg text-sm leading-6 text-[#89978e]">Create an account or sign in to save your delivery details and manage your settings.</p><a href="/signup" className="mt-5 inline-flex rounded-full bg-[#176b3a] px-5 py-3 text-xs font-semibold text-white transition hover:bg-[#12542e]">Sign in or create account</a></section>
              : <div className="mt-7 grid items-start gap-5 lg:grid-cols-[1fr_320px]">
                <form onSubmit={submitProfile} className="grid gap-5">
                  <section className="rounded-[24px] border border-[#e9ece5] bg-white p-5 sm:p-7">
                    <div className="mb-5 flex items-center gap-3"><span className="grid size-10 place-items-center rounded-2xl bg-[#e7f1e8] text-[#438666]"><UserRound size={18} /></span><div><h2 className="font-heading text-base font-semibold text-[#314c35]">Personal details</h2><p className="mt-0.5 text-xs text-[#89978e]">Your sign-in email is shown for reference.</p></div></div>
                    <div className="grid gap-4">
                      <div className="grid grid-cols-2 gap-3">
                        <label className="grid min-w-0 gap-1.5 text-xs font-medium text-[#5d7165]">Username<input required minLength={3} maxLength={40} value={username ?? profile.username} onChange={(event) => setUsername(event.target.value)} placeholder="Your name" className={inputClass + ' min-w-0'} /></label>
                        <label className="grid min-w-0 gap-1.5 text-xs font-medium text-[#5d7165]">Phone number<input required type="tel" autoComplete="tel" value={phone ?? profile.phone} onChange={(event) => setPhone(event.target.value)} placeholder="e.g. 0770 000 000" className={inputClass + ' min-w-0'} /></label>
                      </div>
                      <label className="grid gap-1.5 text-xs font-medium text-[#5d7165]">Email address<input readOnly value={profile.email || 'No email address on this account'} className={`${inputClass} bg-[#f7f8f4] text-[#819188]`} /><span className="text-[10px] font-normal text-[#9aa69e]">Email changes are managed by your sign-in provider.</span></label>
                    </div>
                  </section>

                  <section className="rounded-[24px] border border-[#e9ece5] bg-white p-5 sm:p-7">
                    <div className="mb-5 flex items-center gap-3"><span className="grid size-10 place-items-center rounded-2xl bg-[#e7f1e8] text-[#438666]"><MapPin size={18} /></span><div><h2 className="font-heading text-base font-semibold text-[#314c35]">Delivery address</h2><p className="mt-0.5 text-xs text-[#89978e]">Optional for now. Add it to speed up checkout.</p></div></div>
                    <fieldset><legend className="mb-2 text-xs font-medium text-[#5d7165]">Street</legend><StreetSelector value={neighborhood ?? profile.neighborhood} onChange={setNeighborhood} /></fieldset>
                    <div className="mt-4 grid grid-cols-3 gap-2.5"><label className="grid min-w-0 gap-1.5 text-xs font-medium text-[#5d7165]">Building<input maxLength={160} value={building ?? profile.building} onChange={(event) => setBuilding(event.target.value)} placeholder="Building" className={inputClass + ' min-w-0 px-2'} /></label><label className="grid min-w-0 gap-1.5 text-xs font-medium text-[#5d7165]">Floor<input maxLength={40} value={floor ?? profile.floor} onChange={(event) => setFloor(event.target.value)} placeholder="Floor" className={inputClass + ' min-w-0 px-2'} /></label><label className="grid min-w-0 gap-1.5 text-xs font-medium text-[#5d7165]">Room<input maxLength={40} value={room ?? profile.room} onChange={(event) => setRoom(event.target.value)} placeholder="Room no." className={inputClass + ' min-w-0 px-2'} /></label></div>
                  </section>

                  {saveError && <p role="alert" className="rounded-xl bg-[#fff1ed] px-4 py-3 text-xs leading-5 text-[#9b5140]">{saveError}</p>}
                  {saveMessage && <p role="status" className="inline-flex items-center gap-2 rounded-xl bg-[#eaf4eb] px-4 py-3 text-xs text-[#4d805d]"><Check size={14} />{saveMessage}</p>}
                  {saveMutation.isError && !saveError && <p role="alert" className="rounded-xl bg-[#fff1ed] px-4 py-3 text-xs text-[#9b5140]">{saveMutation.error.message}</p>}
                  <button type="submit" disabled={saveMutation.isPending} className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#176b3a] px-6 text-sm font-semibold text-white transition hover:bg-[#12542e] disabled:opacity-60">{saveMutation.isPending ? 'Saving…' : 'Save profile'}</button>
                </form>

                <aside className="grid gap-4">
                  <section className="rounded-[24px] border border-[#e9ece5] bg-white p-5 sm:p-6"><p className="text-xs font-medium uppercase tracking-[.13em] text-[#83a18d]">Order activity</p><h2 className="mt-1 font-heading text-base font-semibold text-[#314c35]">Your orders</h2><p className="mt-1 text-xs leading-5 text-[#89978e]">Check order progress and review your previous purchases.</p><a href="/orders" className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#176b3a] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#12542e]">View my orders <ArrowLeft size={13} className="rotate-180" /></a></section>
                  <section className="rounded-[24px] border border-[#e9ece5] bg-white p-5 sm:p-6">
                    <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-2xl bg-[#f3f5ee] text-[#66836d]"><ShieldCheck size={18} /></span><div><h2 className="font-heading text-base font-semibold text-[#314c35]">Account settings</h2><p className="mt-0.5 text-xs text-[#89978e]">Signed in securely with Supabase.</p></div></div>
                    <div className="mt-5 border-t border-[#edf0ea] pt-4">
                      <h3 className="text-xs font-semibold text-[#5d7165]">App theme</h3>
                      <p className="mb-3 mt-1 text-[11px] leading-4 text-[#89978e]">System auto follows your device appearance.</p>
                      <ThemePreferenceControl />
                    </div>
                    <form onSubmit={(event) => { event.preventDefault(); setPasswordMessage(''); passwordMutation.mutate() }} className="mt-5 border-t border-[#edf0ea] pt-4"><label className="grid gap-1.5 text-xs font-medium text-[#5d7165]">New password<input type="password" minLength={8} autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="At least 8 characters" className={inputClass} /></label><button type="submit" disabled={passwordMutation.isPending || newPassword.length < 8} className="mt-3 h-10 rounded-full border border-[#dfe7de] px-4 text-xs font-semibold text-[#43634e] transition hover:bg-[#f5f8f3] disabled:opacity-50">{passwordMutation.isPending ? 'Updating…' : 'Update password'}</button>{passwordMutation.isError && <p role="alert" className="mt-2 text-xs text-[#9b5140]">{passwordMutation.error.message}</p>}{passwordMessage && <p role="status" className="mt-2 text-xs text-[#4d805d]">{passwordMessage}</p>}</form>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#edf0ea] pt-4">
                      <button type="button" onClick={() => { void signOut() }} disabled={signingOut} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#176b3a] px-4 text-xs font-semibold text-white transition hover:bg-[#12542e] disabled:cursor-wait disabled:opacity-60">{signingOut ? 'Signing out…' : <><LogOut size={13} />Sign out</>}</button>
                      <button type="button" onClick={requestDeleteAccount} disabled={deleteAccountMutation.isPending} className="inline-flex min-h-10 items-center gap-1.5 px-2 text-[11px] font-medium text-[#9b5140] transition hover:underline disabled:opacity-60"><Trash2 size={13} />{deleteAccountMutation.isPending ? 'Deleting…' : 'Delete account'}</button>
                    </div>
                    {signOutError && <p role="alert" className="mt-3 rounded-xl bg-[#fff1ed] px-3.5 py-2.5 text-xs leading-5 text-[#9b5140]">{signOutError}</p>}
                    {hasBlockingOrders && !deleteError && <p role="status" className="mt-3 rounded-xl bg-[#fff1ed] px-3.5 py-2.5 text-[11px] leading-5 text-[#9b5140]">You have an ongoing order being prepared or out for delivery. Account deletion is unavailable until it is completed.</p>}
                    {deleteError && <p role="alert" className="mt-3 rounded-xl bg-[#fff1ed] px-3.5 py-2.5 text-xs leading-5 text-[#9b5140]">{deleteError}</p>}
                  </section>
                  {profile.isAdmin && <section className="rounded-[24px] border border-[#e9ece5] bg-white p-5 sm:p-6"><p className="text-xs font-medium uppercase tracking-[.13em] text-[#83a18d]">Admin tools</p><h2 className="mt-1 font-heading text-base font-semibold text-[#314c35]">Store management</h2><p className="mt-1 text-xs leading-5 text-[#89978e]">Manage drinks, orders, and storefront settings.</p><div className="mt-4 grid gap-2"><a href="/admin" className="rounded-xl border border-[#e8ece5] px-3.5 py-3 text-xs font-semibold text-[#43634e] transition hover:bg-[#f6f8f4]">Manage drinks</a><a href="/admin/orders" className="rounded-xl border border-[#e8ece5] px-3.5 py-3 text-xs font-semibold text-[#43634e] transition hover:bg-[#f6f8f4]">View incoming orders</a><a href="/admin/settings" onClick={(event) => { event.preventDefault(); window.location.assign('/admin/settings') }} className="rounded-xl border border-[#e8ece5] px-3.5 py-3 text-xs font-semibold text-[#43634e] transition hover:bg-[#f6f8f4]">Store settings</a></div></section>}
                </aside>
              </div>}
      </main>
      {deleteDialogOpen && profile && (
        <div
          className="confirm-dialog-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDeleteDialogOpen(false)
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-account-dialog-title"
            className="confirm-dialog-panel"
          >
            {deleteStep === 1 ? (
              <>
                <span className="confirm-dialog-icon"><Trash2 size={21} /></span>
                <p className="confirm-dialog-eyebrow">Wait a second</p>
                <h2 id="delete-account-dialog-title">Keep your account?</h2>
                <p id="delete-account-dialog-description">
                  If you just need a break, you can sign out instead and keep everything saved for next time.
                </p>

                <ul className="mt-4 grid gap-2 rounded-2xl border border-[#e9ece5] bg-[#f8faf7] p-3.5 text-xs text-[#526b5b]">
                  <li className="flex items-center gap-2.5">
                    <MapPin size={14} className="shrink-0 text-[#438666]" />
                    <span>{profile.neighborhood ? `Saved address (${profile.neighborhood})` : 'Saved delivery details'}</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Heart size={14} className="shrink-0 text-[#438666]" />
                    <span>{profile.favoriteCount} saved {profile.favoriteCount === 1 ? 'favorite' : 'favorites'}</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <PackageCheck size={14} className="shrink-0 text-[#438666]" />
                    <span>{orderCountQuery.data ?? 0} past {(orderCountQuery.data ?? 0) === 1 ? 'order' : 'orders'} for quick reorder</span>
                  </li>
                  {cartCount > 0 && (
                    <li className="flex items-center gap-2.5">
                      <ShoppingBag size={14} className="shrink-0 text-[#438666]" />
                      <span>{cartCount} {cartCount === 1 ? 'drink' : 'drinks'} currently in your bag</span>
                    </li>
                  )}
                </ul>

                <div className="mt-5 grid gap-2">
                  <button
                    type="button"
                    autoFocus
                    onClick={() => setDeleteDialogOpen(false)}
                    className="inline-flex h-11 w-full items-center justify-center rounded-full bg-[#176b3a] px-5 text-xs font-semibold text-white transition hover:bg-[#12542e]"
                  >
                    Keep my account
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteDialogOpen(false)
                      void signOut()
                    }}
                    disabled={signingOut}
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full border border-[#dfe7de] px-5 text-xs font-semibold text-[#43634e] transition hover:bg-[#f5f8f3]"
                  >
                    <LogOut size={13} />
                    {signingOut ? 'Signing out…' : 'Sign out instead'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteStep(2)}
                    className="mt-1 py-1.5 text-[11px] font-medium text-[#89978e] transition hover:text-[#9b5140]"
                  >
                    Continue to delete account
                  </button>
                </div>
              </>
            ) : (
              <>
                <span className="confirm-dialog-icon"><Trash2 size={21} /></span>
                <p className="confirm-dialog-eyebrow">Step 2 of 2 · Permanent action</p>
                <h2 id="delete-account-dialog-title">Before you go…</h2>
                <p id="delete-account-dialog-description">
                  Deleting your account permanently wipes your profile, saved bag, favorites, and order history. This cannot be undone.
                </p>

                <fieldset className="mt-4">
                  <legend className="mb-2 text-[11px] font-medium text-[#5d7165]">Why are you leaving? (optional)</legend>
                  <div className="flex flex-wrap gap-1.5">
                    {deleteReasons.map((reason) => {
                      const selected = deleteReason === reason
                      return (
                        <button
                          key={reason}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setDeleteReason(selected ? '' : reason)}
                          className={`rounded-full border px-3 py-1.5 text-[11px] font-medium transition ${
                            selected
                              ? 'border-[#438666] bg-[#e6f2e7] text-[#205b39]'
                              : 'border-[#e5e9e2] bg-white text-[#62766b] hover:bg-[#f7faf6]'
                          }`}
                        >
                          {reason}
                        </button>
                      )
                    })}
                  </div>
                </fieldset>

                <div className="confirm-dialog-actions mt-5">
                  <button
                    type="button"
                    onClick={() => setDeleteStep(1)}
                    className="confirm-dialog-keep"
                  >
                    Go back
                  </button>
                  <button
                    type="button"
                    disabled={deleteAccountMutation.isPending}
                    onClick={() => {
                      setDeleteError('')
                      setDeleteDialogOpen(false)
                      deleteAccountMutation.mutate()
                    }}
                    className="confirm-dialog-confirm disabled:opacity-60"
                  >
                    {deleteAccountMutation.isPending ? 'Deleting…' : 'Delete account'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      <FloatingNav active="profile" />
    </div>
  </div>
}
