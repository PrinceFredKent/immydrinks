import { useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Check, RefreshCw } from 'lucide-react'
import { AnimatePresence, m } from 'motion/react'
import { hapticSuccess, hapticTick } from '@/lib/haptics'

const PULL_THRESHOLD = 72
const MAX_PULL = 112

type PullState = 'idle' | 'pulling' | 'ready' | 'refreshing' | 'done'

function hasScrollableAncestor(target: EventTarget | null): boolean {
  let node = target instanceof Element ? target : null
  while (node && node !== document.body) {
    if (node.getAttribute('role') === 'dialog' || node.getAttribute('aria-modal') === 'true') {
      return true
    }
    const style = window.getComputedStyle(node)
    const canScrollY = (style.overflowY === 'auto' || style.overflowY === 'scroll') && node.scrollHeight > node.clientHeight
    if (canScrollY && node.scrollTop > 0) return true
    node = node.parentElement
  }
  return false
}

export default function PullToRefresh({ children, onRefreshComplete }: { children: ReactNode; onRefreshComplete?: () => void }) {
  const queryClient = useQueryClient()
  const [pullState, setPullState] = useState<PullState>('idle')
  const [pullDistance, setPullDistance] = useState(0)
  const [refreshError, setRefreshError] = useState(false)

  const startYRef = useRef<number | null>(null)
  const startXRef = useRef<number | null>(null)
  const trackingRef = useRef(false)
  const crossedThresholdRef = useRef(false)

  function onTouchStart(event: React.TouchEvent<HTMLDivElement>) {
    if (pullState === 'refreshing' || pullState === 'done') return
    if (window.scrollY > 2 || event.touches.length !== 1) return
    if (hasScrollableAncestor(event.target)) return

    startYRef.current = event.touches[0].clientY
    startXRef.current = event.touches[0].clientX
    trackingRef.current = false
    crossedThresholdRef.current = false
  }

  function onTouchMove(event: React.TouchEvent<HTMLDivElement>) {
    if (startYRef.current === null || startXRef.current === null) return
    if (pullState === 'refreshing' || pullState === 'done') return

    const touch = event.touches[0]
    const dy = touch.clientY - startYRef.current
    const dx = touch.clientX - startXRef.current

    if (!trackingRef.current) {
      if (dy <= 6) {
        if (dy < -6) startYRef.current = null
        return
      }
      if (Math.abs(dx) > Math.abs(dy)) {
        startYRef.current = null
        return
      }
      if (window.scrollY > 2) {
        startYRef.current = null
        return
      }
      trackingRef.current = true
    }

    const resisted = Math.min(MAX_PULL, dy * 0.48)
    setPullDistance(resisted)

    const isReady = resisted >= PULL_THRESHOLD
    if (isReady && !crossedThresholdRef.current) {
      crossedThresholdRef.current = true
      hapticTick()
    } else if (!isReady && crossedThresholdRef.current) {
      crossedThresholdRef.current = false
    }

    setPullState(isReady ? 'ready' : 'pulling')
  }

  async function onTouchEnd() {
    startYRef.current = null
    startXRef.current = null
    if (!trackingRef.current) return
    trackingRef.current = false

    if (pullDistance >= PULL_THRESHOLD) {
      setRefreshError(false)
      setPullState('refreshing')
      setPullDistance(58)
      const minSpin = new Promise((resolve) => window.setTimeout(resolve, 480))
      try {
        await Promise.all([
          queryClient.refetchQueries({ type: 'active' }, { throwOnError: true }),
          minSpin,
        ])
        onRefreshComplete?.()
        hapticSuccess()
        setPullState('done')
        window.setTimeout(() => {
          setPullState('idle')
          setPullDistance(0)
        }, 420)
      } catch {
        setRefreshError(true)
        setPullState('idle')
        setPullDistance(0)
      }
    } else {
      setPullState('idle')
      setPullDistance(0)
    }
  }

  const progress = Math.min(1, pullDistance / PULL_THRESHOLD)
  const showIndicator = pullState !== 'idle' && pullDistance > 8

  return (
    <div
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={() => void onTouchEnd()}
      onTouchCancel={() => {
        startYRef.current = null
        startXRef.current = null
        trackingRef.current = false
        setPullState('idle')
        setPullDistance(0)
      }}
      className="relative"
    >
      {refreshError && <div role="alert" className="fixed left-1/2 top-4 z-[80] -translate-x-1/2 rounded-full bg-[#fff1ed] px-4 py-2 text-xs text-[#9b5140]">
        Refresh failed. Pull to retry. <button type="button" onClick={() => setRefreshError(false)} className="ml-2 underline">Dismiss</button>
      </div>}
      <AnimatePresence>
        {showIndicator && (
          <m.div
            initial={{ opacity: 0, y: -18, scale: 0.9 }}
            animate={{
              opacity: Math.min(1, progress * 1.15),
              y: Math.max(8, pullDistance - 44),
              scale: pullState === 'ready' || pullState === 'refreshing' ? 1 : 0.94 + progress * 0.06,
            }}
            exit={{ opacity: 0, y: -20, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            aria-live="polite"
            className="pointer-events-none fixed left-1/2 top-0 z-[75] flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#dce8dc] bg-[#fffdf8]/95 px-3.5 py-2 text-xs font-semibold text-[#214b31] shadow-[0_10px_28px_rgba(33,75,49,0.16)] backdrop-blur-md"
          >
            <span
              className={`grid size-6 place-items-center rounded-full transition-colors ${
                pullState === 'done'
                  ? 'bg-[#176b3a] text-white'
                  : pullState === 'ready' || pullState === 'refreshing'
                    ? 'bg-[#e7f1e8] text-[#176b3a]'
                    : 'bg-[#f3f6ee] text-[#61776c]'
              }`}
            >
              {pullState === 'done' ? (
                <Check size={13} />
              ) : (
                <RefreshCw
                  size={13}
                  className={pullState === 'refreshing' ? 'animate-spin' : ''}
                  style={pullState === 'refreshing' ? undefined : { transform: `rotate(${Math.round(progress * 220)}deg)` }}
                />
              )}
            </span>
            <span>
              {pullState === 'refreshing'
                ? 'Refreshing…'
                : pullState === 'done'
                  ? 'Updated'
                  : pullState === 'ready'
                    ? 'Release to refresh'
                    : 'Pull to refresh'}
            </span>
          </m.div>
        )}
      </AnimatePresence>

      <m.div
        animate={{ y: pullDistance > 0 ? pullDistance * 0.55 : 0 }}
        transition={
          pullState === 'pulling' || pullState === 'ready'
            ? { type: 'tween', duration: 0 }
            : { type: 'spring', stiffness: 360, damping: 32 }
        }
      >
        {children}
      </m.div>
    </div>
  )
}
