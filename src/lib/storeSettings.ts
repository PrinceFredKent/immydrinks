import { supabase } from '@/lib/supabase'

export type WeekdayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'
export type DayHours = { open: boolean; start: string; end: string }
export type WeeklyHours = Record<WeekdayKey, DayHours>

export const weekdayOptions: { key: WeekdayKey; label: string }[] = [
  { key: 'mon', label: 'Monday' },
  { key: 'tue', label: 'Tuesday' },
  { key: 'wed', label: 'Wednesday' },
  { key: 'thu', label: 'Thursday' },
  { key: 'fri', label: 'Friday' },
  { key: 'sat', label: 'Saturday' },
  { key: 'sun', label: 'Sunday' },
]

export const defaultWeeklyHours: WeeklyHours = {
  mon: { open: true, start: '08:00', end: '20:00' },
  tue: { open: true, start: '08:00', end: '20:00' },
  wed: { open: true, start: '08:00', end: '20:00' },
  thu: { open: true, start: '08:00', end: '20:00' },
  fri: { open: true, start: '08:00', end: '20:00' },
  sat: { open: true, start: '08:00', end: '20:00' },
  sun: { open: true, start: '08:00', end: '20:00' },
}

export type StoreSettings = {
  mtn_mobile_money: string
  airtel_money: string
  weekly_hours?: WeeklyHours | null
}

export const emptyStoreSettings: StoreSettings = {
  mtn_mobile_money: '',
  airtel_money: '',
  weekly_hours: defaultWeeklyHours,
}

export function normalizeWeeklyHours(raw?: Partial<Record<WeekdayKey, Partial<DayHours>>> | null): WeeklyHours {
  const result = { ...defaultWeeklyHours }
  for (const { key } of weekdayOptions) {
    const day = raw?.[key]
    result[key] = {
      open: typeof day?.open === 'boolean' ? day.open : defaultWeeklyHours[key].open,
      start: typeof day?.start === 'string' && /^\d{1,2}:\d{2}$/.test(day.start) ? day.start : defaultWeeklyHours[key].start,
      end: typeof day?.end === 'string' && /^\d{1,2}:\d{2}$/.test(day.end) ? day.end : defaultWeeklyHours[key].end,
    }
  }
  return result
}

function parseMinutes(time: string, fallback: number): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim())
  if (!match) return fallback
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return fallback
  return hours * 60 + minutes
}

const weekdayMap: Record<string, WeekdayKey> = {
  Mon: 'mon',
  Tue: 'tue',
  Wed: 'wed',
  Thu: 'thu',
  Fri: 'fri',
  Sat: 'sat',
  Sun: 'sun',
}

const orderedKeys: WeekdayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']

export type NextStoreOpening = { when: string; time: string }

export function getNextStoreOpening(weeklyHours?: WeeklyHours | null, now = new Date()): NextStoreOpening | null {
  const hours = normalizeWeeklyHours(weeklyHours)
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Kampala',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const weekdayLabel = parts.find((part) => part.type === 'weekday')?.value ?? 'Mon'
  const todayIndex = orderedKeys.indexOf(weekdayMap[weekdayLabel] ?? 'mon')
  const nowMinutes = Number(parts.find((part) => part.type === 'hour')?.value ?? now.getHours()) * 60
    + Number(parts.find((part) => part.type === 'minute')?.value ?? now.getMinutes())

  for (let offset = 0; offset <= orderedKeys.length; offset += 1) {
    const dayIndex = (todayIndex + offset) % orderedKeys.length
    const key = orderedKeys[dayIndex]
    const dayHours = hours[key]
    if (!dayHours.open) continue

    const startMinutes = parseMinutes(dayHours.start, 8 * 60)
    const endMinutes = parseMinutes(dayHours.end, 20 * 60)
    if (startMinutes === endMinutes) continue
    if (offset === 0 && startMinutes <= nowMinutes) continue

    const hour = Math.floor(startMinutes / 60)
    const minute = startMinutes % 60
    const displayHour = hour % 12 || 12
    const period = hour < 12 ? 'AM' : 'PM'
    const when = offset === 0 ? 'later today' : offset === 1 ? 'tomorrow' : `on ${weekdayOptions[dayIndex].label}`
    return { when, time: `${displayHour}:${String(minute).padStart(2, '0')} ${period}` }
  }

  return null
}

export function isStoreOpenNow(weeklyHours?: WeeklyHours | null, now = new Date()): boolean {
  const hours = normalizeWeeklyHours(weeklyHours)
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Kampala',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const weekdayLabel = parts.find((part) => part.type === 'weekday')?.value ?? 'Mon'
  const todayKey = weekdayMap[weekdayLabel] ?? 'mon'
  const todayIndex = orderedKeys.indexOf(todayKey)
  const yesterdayKey = orderedKeys[(todayIndex + 6) % 7]
  const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? now.getHours())
  const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? now.getMinutes())
  const nowMins = hour * 60 + minute

  const today = hours[todayKey]
  if (today.open) {
    const startMins = parseMinutes(today.start, 8 * 60)
    const endMins = parseMinutes(today.end, 20 * 60)
    if (startMins === endMins) return true
    if (startMins < endMins) {
      if (nowMins >= startMins && nowMins < endMins) return true
    } else if (nowMins >= startMins) {
      return true
    }
  }

  const yesterday = hours[yesterdayKey]
  if (yesterday.open) {
    const yStart = parseMinutes(yesterday.start, 8 * 60)
    const yEnd = parseMinutes(yesterday.end, 20 * 60)
    if (yStart > yEnd && nowMins < yEnd) return true
  }

  return false
}

export async function fetchStoreSettings(): Promise<StoreSettings> {
  if (!supabase) return emptyStoreSettings
  const { data, error } = await supabase
    .from('store_settings')
    .select('mtn_mobile_money, airtel_money, weekly_hours')
    .eq('id', 1)
    .maybeSingle()
  if (error) {
    if (/weekly_hours/i.test(error.message)) {
      const fallback = await supabase
        .from('store_settings')
        .select('mtn_mobile_money, airtel_money')
        .eq('id', 1)
        .maybeSingle()
      if (fallback.error) throw fallback.error
      return fallback.data ? { ...fallback.data, weekly_hours: defaultWeeklyHours } : emptyStoreSettings
    }
    throw error
  }
  return data ? { ...data, weekly_hours: normalizeWeeklyHours(data.weekly_hours) } : emptyStoreSettings
}

export async function saveStoreSettings(settings: StoreSettings) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase
    .from('store_settings')
    .update(settings)
    .eq('id', 1)
  if (error) throw error
}
