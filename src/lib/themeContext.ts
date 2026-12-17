import { createContext, useContext } from 'react'

export type ThemePreference = 'auto' | 'light' | 'dark'

export const THEME_STORAGE_KEY = 'immy-drinks-theme'
export const THEME_ONBOARDING_KEY = 'immy-drinks-theme-onboarding-complete'

export type ThemeContextValue = {
  preference: ThemePreference
  setPreference: (preference: ThemePreference) => void
  completeOnboarding: () => void
}

export const ThemeContext = createContext<ThemeContextValue | null>(null)

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme must be used within a ThemeProvider.')
  return context
}

export function getThemeOnboardingComplete() {
  return window.localStorage.getItem(THEME_ONBOARDING_KEY) === 'true'
}
