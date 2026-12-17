import { useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'
import ThemePreferenceControl from '@/components/ThemePreferenceControl'
import { getThemeOnboardingComplete, useTheme } from '@/lib/themeContext'

export default function ThemeOnboardingSheet() {
  const { completeOnboarding } = useTheme()
  const [isOpen, setIsOpen] = useState(() => !getThemeOnboardingComplete())

  useEffect(() => {
    if (!isOpen) return
    const previousOverflow = document.body.style.overflow
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        completeOnboarding()
        setIsOpen(false)
      }
    }
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [isOpen, completeOnboarding])

  if (!isOpen) return null

  function closeSheet() {
    completeOnboarding()
    setIsOpen(false)
  }

  return <div className="theme-sheet-overlay" onMouseDown={(event) => {
    if (event.target === event.currentTarget) closeSheet()
  }}>
    <section
      role="dialog"
      aria-modal="true"
      aria-labelledby="theme-sheet-title"
      aria-describedby="theme-sheet-description"
      className="theme-sheet-panel"
    >
      <div className="mx-auto mb-5 h-1 w-10 rounded-full bg-[#dfe7de]" />
      <button
        type="button"
        aria-label="Close theme chooser"
        onClick={closeSheet}
        className="absolute right-5 top-5 grid size-8 place-items-center rounded-full text-[#71857a] hover:bg-[#f3f5ee]"
      >
        <X size={17} />
      </button>
      <p className="text-[11px] font-semibold uppercase tracking-[.15em] text-[#83a18d]">Make it yours</p>
      <h2 id="theme-sheet-title" className="mt-1 font-heading text-xl font-semibold text-[#214b31]">Choose your app theme</h2>
      <p id="theme-sheet-description" className="mt-1.5 text-sm leading-5 text-[#7e8e84]">You can change this anytime in your profile settings.</p>
      <div className="mt-5">
        <ThemePreferenceControl />
      </div>
      <p className="mt-3 text-[11px] text-[#89978e]"><span className="font-semibold text-[#4f7758]">System auto</span> is selected by default.</p>
      <button
        type="button"
        onClick={closeSheet}
        className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#176b3a] px-5 text-sm font-semibold text-white transition hover:bg-[#12542e]"
      >
        <Check size={16} />
        Continue
      </button>
    </section>
  </div>
}
