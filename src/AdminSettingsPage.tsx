import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ChevronDown, Clock3, LoaderCircle, MapPin, Save, ShieldCheck, Smartphone } from 'lucide-react'
import FloatingNav from '@/components/FloatingNav'
import AdminNavLinks from '@/components/AdminNavLinks'
import {
  fetchStoreSettings,
  isStoreOpenNow,
  normalizeWeeklyHours,
  saveStoreSettings,
  weekdayOptions,
  type StoreSettings,
  type WeekdayKey,
  type WeeklyHours,
} from '@/lib/storeSettings'
import { supabase } from '@/lib/supabase'

async function fetchSettingsAdminAccess() {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.auth.getUser()
  if (error) throw error
  const user = data.user
  return { signedIn: Boolean(user), isAdmin: user?.app_metadata?.role === 'admin' }
}

function SettingsForm({ initialSettings }: { initialSettings: StoreSettings }) {
  const queryClient = useQueryClient()
  const [mtn, setMtn] = useState(initialSettings.mtn_mobile_money)
  const [airtel, setAirtel] = useState(initialSettings.airtel_money)
  const [weeklyHours, setWeeklyHours] = useState<WeeklyHours>(() => normalizeWeeklyHours(initialSettings.weekly_hours))
  const currentlyOpen = isStoreOpenNow(weeklyHours)
  const saveMutation = useMutation({
    mutationFn: () => saveStoreSettings({
      mtn_mobile_money: mtn.trim(),
      airtel_money: airtel.trim(),
      weekly_hours: weeklyHours,
    }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['store-settings'] }) },
  })

  function updateDay(key: WeekdayKey, patch: Partial<WeeklyHours[WeekdayKey]>) {
    setWeeklyHours((current) => ({ ...current, [key]: { ...current[key], ...patch } }))
  }

  function applyMondayToAll() {
    const mon = weeklyHours.mon
    setWeeklyHours((current) => {
      const next = { ...current }
      for (const { key } of weekdayOptions) {
        if (next[key].open) next[key] = { ...next[key], start: mon.start, end: mon.end }
      }
      return next
    })
  }

  return <form onSubmit={(event) => { event.preventDefault(); saveMutation.mutate() }} className="grid gap-5 p-5 sm:grid-cols-2 sm:p-7">
    <details className="group rounded-2xl border border-[#e9ece5] bg-[#fafbf8] sm:col-span-2">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 [&::-webkit-details-marker]:hidden">
        <span>
          <span className="block text-xs font-semibold text-[#314c35]">Business hours (Kampala)</span>
          <span className="mt-0.5 block text-[11px] text-[#89978e]">Set open days and hours. The storefront updates automatically.</span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <span className={`rounded-full px-3 py-1 text-[11px] font-semibold ${currentlyOpen ? 'bg-[#edf5ec] text-[#4f7758]' : 'bg-[#fff1ed] text-[#9b5140]'}`}>{currentlyOpen ? 'Open now' : 'Closed now'}</span>
          <ChevronDown size={16} aria-hidden="true" className="text-[#71857a] transition-transform group-open:rotate-180" />
        </span>
      </summary>

      <div className="grid gap-3 px-4 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-[#89978e]">Edit each day or copy Monday’s hours to all open days.</p>
          <button type="button" onClick={applyMondayToAll} className="min-h-10 rounded-full border border-[#e2e9e1] bg-white px-3.5 text-[11px] font-semibold text-[#5d7165] transition hover:bg-[#f4f8f1]">
            Copy Monday to open days
          </button>
        </div>

        <div className="divide-y divide-[#edf0ea] rounded-xl border border-[#e9ece5] bg-white">
          {weekdayOptions.map(({ key, label }) => {
            const day = weeklyHours[key]
            return (
              <div key={key} className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5">
                <span className={`min-w-[100px] text-xs font-semibold ${day.open ? 'text-[#314c35]' : 'text-[#89978e]'}`}>{label}</span>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {day.open ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="time"
                        required
                        aria-label={`${label} opening time`}
                        value={day.start}
                        onChange={(event) => updateDay(key, { start: event.target.value })}
                        className="h-9 rounded-lg border border-[#e2e8e0] bg-[#fffefa] px-2.5 text-xs text-[#2c4934] outline-none focus:border-[#81ae8d]"
                      />
                      <span className="text-xs text-[#89978e]">–</span>
                      <input
                        type="time"
                        required
                        aria-label={`${label} closing time`}
                        value={day.end}
                        onChange={(event) => updateDay(key, { end: event.target.value })}
                        className="h-9 rounded-lg border border-[#e2e8e0] bg-[#fffefa] px-2.5 text-xs text-[#2c4934] outline-none focus:border-[#81ae8d]"
                      />
                    </div>
                  ) : <span className="px-2 text-xs font-medium text-[#9b5140]">Closed</span>}
                  <button type="button" onClick={() => updateDay(key, { open: !day.open })} aria-label={day.open ? `Mark ${label} closed` : `Open ${label}`} aria-pressed={!day.open} className={`min-h-9 min-w-[82px] rounded-full border px-3 text-[11px] font-semibold transition ${day.open ? 'border-[#eadbd6] text-[#9b5140] hover:bg-[#fff1ed]' : 'border-[#d6e5d8] text-[#28734b] hover:bg-[#edf5ec]'}`}>
                    {day.open ? 'Close day' : 'Open day'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </details>
    <label className="grid gap-2 text-xs font-semibold text-[#526b5b]">MTN Mobile Money number
      <input type="tel" autoComplete="tel" value={mtn} onChange={(event) => setMtn(event.target.value)} placeholder="e.g. 0770 000 000" className="h-12 rounded-xl border border-[#e2e8e0] bg-[#fffefa] px-3.5 text-sm font-normal text-[#2c4934] outline-none transition focus:border-[#81ae8d] focus:ring-4 focus:ring-[#176b3a]/10" />
    </label>
    <label className="grid gap-2 text-xs font-semibold text-[#526b5b]">Airtel Money number
      <input type="tel" autoComplete="tel" value={airtel} onChange={(event) => setAirtel(event.target.value)} placeholder="e.g. 0750 000 000" className="h-12 rounded-xl border border-[#e2e8e0] bg-[#fffefa] px-3.5 text-sm font-normal text-[#2c4934] outline-none transition focus:border-[#81ae8d] focus:ring-4 focus:ring-[#176b3a]/10" />
    </label>
    <p className="text-xs leading-5 text-[#819086] sm:col-span-2">These business numbers are shown to customers who select Mobile Money at checkout. Only enter numbers used to receive store payments.</p>
    {saveMutation.isError && <p role="alert" className="rounded-xl bg-[#fff1ed] px-4 py-3 text-xs text-[#9b5140] sm:col-span-2">Couldn’t save settings: {saveMutation.error.message}</p>}
    {saveMutation.isSuccess && <p role="status" className="inline-flex items-center gap-2 text-xs font-medium text-[#4f7758] sm:col-span-2"><Check size={15} />Store settings saved to Supabase.</p>}
    <div className="flex justify-end sm:col-span-2"><button type="submit" disabled={saveMutation.isPending} className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#176b3a] px-5 text-sm font-semibold text-white transition hover:bg-[#12542e] disabled:cursor-wait disabled:opacity-60">{saveMutation.isPending ? <><LoaderCircle size={16} className="animate-spin" />Saving…</> : <><Save size={16} />Save settings</>}</button></div>
  </form>
}

function AccessMessage({ signedIn, error }: { signedIn: boolean; error?: string }) {
  return <div className="min-h-screen bg-[#fffbf4] px-5 pb-32 text-[#263d32] sm:px-8"><main className="mx-auto max-w-[720px] pt-20 sm:pt-28"><section className="rounded-[26px] border border-[#e9ece5] bg-white p-7 sm:p-10"><span className="grid size-12 place-items-center rounded-2xl bg-[#edf4ed] text-[#438666]"><ShieldCheck size={21} /></span><p className="mt-5 text-xs font-medium uppercase tracking-[.15em] text-[#83a18d]">Store management</p><h1 className="mt-2 font-heading text-2xl font-semibold text-[#214b31]">Administrator access required</h1><p className="mt-2 text-sm leading-6 text-[#89978e]">{error || (signedIn ? 'This account does not have the store administrator role.' : 'Sign in with the administrator account to manage store settings.')}</p><a href={signedIn ? '/profile' : '/signup'} className="mt-5 inline-flex rounded-full bg-[#176b3a] px-5 py-3 text-xs font-semibold text-white">{signedIn ? 'Back to profile' : 'Sign in'}</a></section></main><FloatingNav active="home" /></div>
}

export default function AdminSettingsPage() {
  const accessQuery = useQuery({ queryKey: ['catalog-admin-access'], queryFn: fetchSettingsAdminAccess, retry: false })
  const settingsQuery = useQuery({ queryKey: ['store-settings'], queryFn: fetchStoreSettings, enabled: accessQuery.data?.isAdmin === true })

  if (accessQuery.isLoading) return <div className="grid min-h-screen place-items-center bg-[#fffbf4] px-5 pb-28 text-sm text-[#899990]">Checking administrator access…<FloatingNav active="home" /></div>
  if (accessQuery.isError || !accessQuery.data?.isAdmin) return <AccessMessage signedIn={accessQuery.data?.signedIn ?? false} error={accessQuery.isError ? accessQuery.error.message : undefined} />

  return <div className="min-h-screen bg-[#fffbf4] px-5 pb-32 text-[#263d32] sm:px-8">
    <div className="mx-auto max-w-[1180px]">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e8ebe4] py-5 sm:py-7">
        <a href="/" className="flex items-center gap-3 text-sm font-semibold tracking-tight text-[#2c4934]"><img src="/immy-drinks-logo.png" alt="" className="size-11 shrink-0 object-contain" /><span>Immy Drinks</span><span className="ml-1 rounded-full bg-[#eef4ee] px-2.5 py-1 text-[10px] font-medium text-[#4a7459]">ADMIN</span></a>
        <AdminNavLinks active="settings" />
      </header>

      <main className="mx-auto max-w-[980px] pb-6 pt-8 sm:pt-12">
        <div><p className="text-xs font-medium uppercase tracking-[.16em] text-[#83a18d]">Store configuration</p><h1 className="mt-2 font-heading text-3xl font-semibold tracking-[-.04em] text-[#214b31] sm:text-4xl">Admin settings</h1><p className="mt-2 text-sm text-[#7e8e84]">Manage the payment details customers see when placing an order.</p></div>

        <section className="mt-7 overflow-hidden rounded-[26px] border border-[#e9ece5] bg-white shadow-[0_10px_32px_rgba(41,75,60,.04)]">
          <div className="flex items-center gap-3 border-b border-[#edf0ea] px-5 py-5 sm:px-7"><span className="grid size-11 place-items-center rounded-2xl bg-[#e7f1e8] text-[#438666]"><Smartphone size={19} /></span><div><h2 className="font-heading text-base font-semibold text-[#314c35]">Mobile Money numbers</h2><p className="mt-1 text-xs text-[#89978e]">Business receiving numbers for checkout</p></div></div>
          {settingsQuery.isLoading && <div className="grid min-h-36 place-items-center text-sm text-[#89978e]"><span className="inline-flex items-center gap-2"><LoaderCircle size={16} className="animate-spin" />Loading saved settings…</span></div>}
          {settingsQuery.isError && <p role="alert" className="m-5 rounded-xl bg-[#fff1ed] px-4 py-3 text-xs leading-5 text-[#9b5140] sm:m-7">Couldn’t load settings: {settingsQuery.error.message}. Confirm <code>supabase/store-settings.sql</code> has been run in your Supabase project, then reload.</p>}
          {settingsQuery.data && <SettingsForm key={settingsQuery.dataUpdatedAt} initialSettings={settingsQuery.data} />}
        </section>

        <section className="mt-5 rounded-[26px] border border-[#e9ece5] bg-white p-5 sm:p-7">
          <div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-2xl bg-[#f3f5ee] text-[#66836d]"><MapPin size={19} /></span><div><h2 className="font-heading text-base font-semibold text-[#314c35]">Delivery overview</h2><p className="mt-1 text-xs text-[#89978e]">Current storefront delivery information</p></div></div>
          <div className="mt-5 grid gap-3 sm:grid-cols-3"><div className="rounded-2xl bg-[#f8faf6] p-4"><p className="text-[10px] font-medium uppercase tracking-wide text-[#91a096]">Estimated duration</p><p className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-[#405c47]"><Clock3 size={14} className="text-[#438666]" />10–15 min</p></div><div className="rounded-2xl bg-[#f8faf6] p-4"><p className="text-[10px] font-medium uppercase tracking-wide text-[#91a096]">Service streets</p><p className="mt-1 text-sm font-semibold text-[#405c47]">Nasser Road · Nkrumah</p></div><div className="rounded-2xl bg-[#f8faf6] p-4"><p className="text-[10px] font-medium uppercase tracking-wide text-[#91a096]">Mobile Money minimum</p><p className="mt-1 text-sm font-semibold text-[#405c47]">UGX 5,000</p></div></div>
          <p className="mt-4 text-[11px] leading-5 text-[#94a098]">These are the current storefront rules. They are shown here for reference and are not editable from this page.</p>
        </section>
        <p className="mt-5 text-center text-[11px] text-[#a0aaa3]">Store settings are saved in your Supabase project.</p>
      </main>
    </div>
    <FloatingNav active="profile" />
  </div>
}
