import { useEffect, useState } from 'react'
import SnowfallEffect from 'react-snowfall'

const reducedMotionQuery = '(prefers-reduced-motion: reduce)'

export default function Snowfall() {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia(reducedMotionQuery).matches,
  )
  const [isVisible, setIsVisible] = useState(() =>
    typeof document === 'undefined' ? true : !document.hidden,
  )

  useEffect(() => {
    const mediaQuery = window.matchMedia(reducedMotionQuery)
    const updatePreference = () => setPrefersReducedMotion(mediaQuery.matches)
    const updateVisibility = () => setIsVisible(!document.hidden)

    updatePreference()
    updateVisibility()
    mediaQuery.addEventListener('change', updatePreference)
    document.addEventListener('visibilitychange', updateVisibility)
    return () => {
      mediaQuery.removeEventListener('change', updatePreference)
      document.removeEventListener('visibilitychange', updateVisibility)
    }
  }, [])

  if (prefersReducedMotion || !isVisible) return null

  return (
    <div aria-hidden="true" style={{ position: 'fixed', zIndex: 70, inset: 0, pointerEvents: 'none' }}>
      <SnowfallEffect
        snowflakeCount={52}
        radius={[0.5, 1.8]}
        speed={[0.55, 1.3]}
        wind={[-0.35, 0.65]}
        color="rgba(255, 255, 255, 0.6)"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
        }}
      />
    </div>
  )
}
