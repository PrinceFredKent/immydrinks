import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Check, MapPin, ShieldCheck, UserRound } from 'lucide-react'
import FloatingNav from '@/components/FloatingNav'
import { supabase } from '@/lib/supabase'

type Profile = {
  id: string
  email: string
  username: string
  phone: string
  neighborhood: string
  building: string
  floor: string
  room: string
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
  const [newPassword, setNewPassword] = useState('')
  const [passwordMessage, setPasswordMessage] = useState('')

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

  function signOut() {
    if (!supabase) return
    void supabase.auth.signOut().then(({ error }) => {
      if (error) setSaveError(error.message)
      else {
        queryClient.clear()
        window.location.replace('/signup')
      }
    })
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
                    <div className="grid gap-4 sm:grid-cols-2"><label className="grid gap-1.5 text-xs font-medium text-[#5d7165]">Username<input required minLength={3} maxLength={40} value={username ?? profile.username} onChange={(event) => setUsername(event.target.value)} placeholder="Your name" className={inputClass} /></label><label className="grid gap-1.5 text-xs font-medium text-[#5d7165]">Phone number<input required type="tel" autoComplete="tel" value={phone ?? profile.phone} onChange={(event) => setPhone(event.target.value)} placeholder="e.g. 0770 000 000" className={inputClass} /></label><label className="grid gap-1.5 text-xs font-medium text-[#5d7165] sm:col-span-2">Email address<input readOnly value={profile.email || 'No email address on this account'} className={`${inputClass} bg-[#f7f8f4] text-[#819188]`} /><span className="text-[10px] font-normal text-[#9aa69e]">Email changes are managed by your sign-in provider.</span></label></div>
                  </section>

                  <section className="rounded-[24px] border border-[#e9ece5] bg-white p-5 sm:p-7">
                    <div className="mb-5 flex items-center gap-3"><span className="grid size-10 place-items-center rounded-2xl bg-[#e7f1e8] text-[#438666]"><MapPin size={18} /></span><div><h2 className="font-heading text-base font-semibold text-[#314c35]">Delivery address</h2><p className="mt-0.5 text-xs text-[#89978e]">Optional for now. Add it to speed up checkout.</p></div></div>
                    <fieldset><legend className="mb-2 text-xs font-medium text-[#5d7165]">Street</legend><div className="grid grid-cols-2 gap-2">{(['Nasser Road', 'Nkrumah'] as const).map((street) => <button key={street} type="button" onClick={() => setNeighborhood((neighborhood ?? profile.neighborhood) === street ? '' : street)} aria-pressed={(neighborhood ?? profile.neighborhood) === street} className={`h-11 rounded-xl border px-3 text-sm font-medium transition ${(neighborhood ?? profile.neighborhood) === street ? 'border-[#8ab39a] bg-[#f4f8f1] text-[#286849]' : 'border-[#e9ece5] text-[#62766b] hover:bg-[#f8faf7]'}`}>{street}</button>)}</div></fieldset>
                    <div className="mt-4 grid grid-cols-3 gap-2.5"><label className="grid min-w-0 gap-1.5 text-xs font-medium text-[#5d7165]">Building<input maxLength={160} value={building ?? profile.building} onChange={(event) => setBuilding(event.target.value)} placeholder="Building" className={inputClass + ' min-w-0 px-2'} /></label><label className="grid min-w-0 gap-1.5 text-xs font-medium text-[#5d7165]">Floor<input maxLength={40} value={floor ?? profile.floor} onChange={(event) => setFloor(event.target.value)} placeholder="Floor" className={inputClass + ' min-w-0 px-2'} /></label><label className="grid min-w-0 gap-1.5 text-xs font-medium text-[#5d7165]">Room<input maxLength={40} value={room ?? profile.room} onChange={(event) => setRoom(event.target.value)} placeholder="Room no." className={inputClass + ' min-w-0 px-2'} /></label></div>
                  </section>

                  {saveError && <p role="alert" className="rounded-xl bg-[#fff1ed] px-4 py-3 text-xs leading-5 text-[#9b5140]">{saveError}</p>}
                  {saveMessage && <p role="status" className="inline-flex items-center gap-2 rounded-xl bg-[#eaf4eb] px-4 py-3 text-xs text-[#4d805d]"><Check size={14} />{saveMessage}</p>}
                  {saveMutation.isError && !saveError && <p role="alert" className="rounded-xl bg-[#fff1ed] px-4 py-3 text-xs text-[#9b5140]">{saveMutation.error.message}</p>}
                  <button type="submit" disabled={saveMutation.isPending} className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#176b3a] px-6 text-sm font-semibold text-white transition hover:bg-[#12542e] disabled:opacity-60">{saveMutation.isPending ? 'Saving…' : 'Save profile'}</button>
                </form>

                <aside className="grid gap-4">
                  <section className="rounded-[24px] border border-[#e9ece5] bg-white p-5 sm:p-6"><p className="text-xs font-medium uppercase tracking-[.13em] text-[#83a18d]">Order activity</p><h2 className="mt-1 font-heading text-base font-semibold text-[#314c35]">Your orders</h2><p className="mt-1 text-xs leading-5 text-[#89978e]">Check order progress and review your previous purchases.</p><a href="/orders" className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#176b3a] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#12542e]">View my orders <ArrowLeft size={13} className="rotate-180" /></a></section>
                  <section className="rounded-[24px] border border-[#e9ece5] bg-white p-5 sm:p-6"><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-2xl bg-[#f3f5ee] text-[#66836d]"><ShieldCheck size={18} /></span><div><h2 className="font-heading text-base font-semibold text-[#314c35]">Account settings</h2><p className="mt-0.5 text-xs text-[#89978e]">Signed in securely with Supabase.</p></div></div><form onSubmit={(event) => { event.preventDefault(); setPasswordMessage(''); passwordMutation.mutate() }} className="mt-5 border-t border-[#edf0ea] pt-4"><label className="grid gap-1.5 text-xs font-medium text-[#5d7165]">New password<input type="password" minLength={8} autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="At least 8 characters" className={inputClass} /></label><button type="submit" disabled={passwordMutation.isPending || newPassword.length < 8} className="mt-3 h-10 rounded-full border border-[#dfe7de] px-4 text-xs font-semibold text-[#43634e] transition hover:bg-[#f5f8f3] disabled:opacity-50">{passwordMutation.isPending ? 'Updating…' : 'Update password'}</button>{passwordMutation.isError && <p role="alert" className="mt-2 text-xs text-[#9b5140]">{passwordMutation.error.message}</p>}{passwordMessage && <p role="status" className="mt-2 text-xs text-[#4d805d]">{passwordMessage}</p>}</form><button onClick={signOut} className="mt-4 border-t border-[#edf0ea] pt-4 text-xs font-medium text-[#9b5c4d] hover:text-[#7e3f34]">Sign out</button></section>
                  {profile.isAdmin && <section className="rounded-[24px] border border-[#e9ece5] bg-white p-5 sm:p-6"><p className="text-xs font-medium uppercase tracking-[.13em] text-[#83a18d]">Admin tools</p><h2 className="mt-1 font-heading text-base font-semibold text-[#314c35]">Store management</h2><p className="mt-1 text-xs leading-5 text-[#89978e]">Manage drinks, orders, and storefront settings.</p><div className="mt-4 grid gap-2"><a href="/admin" className="rounded-xl border border-[#e8ece5] px-3.5 py-3 text-xs font-semibold text-[#43634e] transition hover:bg-[#f6f8f4]">Manage drinks</a><a href="/admin/orders" className="rounded-xl border border-[#e8ece5] px-3.5 py-3 text-xs font-semibold text-[#43634e] transition hover:bg-[#f6f8f4]">View incoming orders</a><a href="/admin/settings" onClick={(event) => { event.preventDefault(); window.location.assign('/admin/settings') }} className="rounded-xl border border-[#e8ece5] px-3.5 py-3 text-xs font-semibold text-[#43634e] transition hover:bg-[#f6f8f4]">Store settings</a></div></section>}
                </aside>
              </div>}
      </main>
      <FloatingNav active="profile" />
    </div>
  </div>
}
