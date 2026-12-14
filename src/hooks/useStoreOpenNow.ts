import { useEffect, useState } from 'react'
import { isStoreOpenNow, type WeeklyHours } from '@/lib/storeSettings'

export function useStoreOpenNow(weeklyHours?: WeeklyHours | null) {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  return isStoreOpenNow(weeklyHours, now)
}
