import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { THEME_ONBOARDING_KEY, THEME_STORAGE_KEY, ThemeContext, type ThemePreference } from '@/lib/themeContext'

function readPreference(): ThemePreference {
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY)
  const preference = stored === 'light' || stored === 'dark' ? stored : 'auto'
  applyTheme(preference, window.matchMedia('(prefers-color-scheme: dark)').matches)
  return preference
}

function applyTheme(preference: ThemePreference, systemIsDark: boolean) {
  document.documentElement.dataset.colorMode = preference === 'auto'
    ? systemIsDark ? 'dark' : 'light'
    : preference
  document.documentElement.style.colorScheme = preference === 'auto'
    ? 'light dark'
    : preference
}

function getColorMode(preference: ThemePreference, systemIsDark: boolean) {
  return preference === 'auto' ? systemIsDark ? 'dark' : 'light' : preference
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(() => readPreference())

  const completeOnboarding = useCallback(() => {
    window.localStorage.setItem(THEME_ONBOARDING_KEY, 'true')
  }, [])

  const setPreference = useCallback((nextPreference: ThemePreference) => {
    const systemIsDark = window.matchMedia('(prefers-color-scheme: dark)').matches
    const currentMode = document.documentElement.dataset.colorMode
    const nextMode = getColorMode(nextPreference, systemIsDark)
    const updatePreference = () => {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextPreference)
      applyTheme(nextPreference, systemIsDark)
      setPreferenceState(nextPreference)
      completeOnboarding()
    }

    if (
      currentMode !== nextMode
      && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      && typeof document.startViewTransition === 'function'
    ) {
      document.documentElement.dataset.themeTransition = nextMode
      const transition = document.startViewTransition(() => flushSync(updatePreference))
      const clearTransition = () => {
        if (document.documentElement.dataset.themeTransition === nextMode) {
          delete document.documentElement.dataset.themeTransition
        }
      }
      void transition.finished.then(clearTransition, clearTransition)
      return
    }

    updatePreference()
  }, [completeOnboarding])

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const updateTheme = () => applyTheme(preference, mediaQuery.matches)
    updateTheme()
    mediaQuery.addEventListener('change', updateTheme)
    return () => mediaQuery.removeEventListener('change', updateTheme)
  }, [preference])

  const value = useMemo(() => ({
    preference,
    setPreference,
    completeOnboarding,
  }), [preference, setPreference, completeOnboarding])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
