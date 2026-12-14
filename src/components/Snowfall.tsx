import { useEffect, useState } from 'react'
import SnowfallEffect from 'react-snowfall'

const reducedMotionQuery = '(prefers-reduced-motion: reduce)'

export default function Snowfall() {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia(reducedMotionQuery).matches,
  )

  useEffect(() => {
    const mediaQuery = window.matchMedia(reducedMotionQuery)
    const updatePreference = () => setPrefersReducedMotion(mediaQuery.matches)

    updatePreference()
    mediaQuery.addEventListener('change', updatePreference)
    return () => mediaQuery.removeEventListener('change', updatePreference)
  }, [])

  if (prefersReducedMotion) return null

  return <div aria-hidden="true" style={{ position: 'fixed', zIndex: 70, inset: 0, pointerEvents: 'none' }}>
    <SnowfallEffect
      snowflakeCount={58}
      radius={[0.4, 1.9]}
      speed={[0.55, 1.35]}
      wind={[-0.35, 0.65]}
      color="rgba(255, 255, 255, 0.62)"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        filter: 'blur(0.25px)',
      }}
    />
  </div>
}
