const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

function canVibrate(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false
  if (typeof navigator.vibrate !== 'function') return false
  if (window.matchMedia?.(REDUCED_MOTION_QUERY).matches) return false
  return true
}

function trigger(pattern: number | number[]) {
  if (!canVibrate()) return
  try {
    navigator.vibrate(pattern)
  } catch {
    // Ignore browsers that block vibration before user gesture or in restricted contexts.
  }
}

/** Crisp light tap for pull-to-refresh threshold, category switches, and steppers. */
export function hapticTick() {
  trigger(10)
}

/** Double-pulse confirmation when a refresh completes or an item is added to bag. */
export function hapticSuccess() {
  trigger([12, 35, 18])
}

/** Subtle heartbeat pulse when toggling a favorite drink. */
export function hapticHeart() {
  trigger([10, 25, 14])
}
