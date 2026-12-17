import { Check, Monitor, Moon, Sun } from 'lucide-react'
import { useTheme, type ThemePreference } from '@/lib/themeContext'

const themeChoices: { value: ThemePreference; label: string; description: string; Icon: typeof Monitor }[] = [
  { value: 'auto', label: 'System auto', description: 'Follow your device', Icon: Monitor },
  { value: 'light', label: 'Light', description: 'Fresh and bright', Icon: Sun },
  { value: 'dark', label: 'Dark', description: 'Easy on the eyes', Icon: Moon },
]

export default function ThemePreferenceControl() {
  const { preference, setPreference } = useTheme()

  return <fieldset>
    <legend className="sr-only">App theme</legend>
    <div role="group" aria-label="App theme" className="grid grid-cols-3 gap-2">
      {themeChoices.map(({ value, label, description, Icon }) => {
        const selected = preference === value
        return <button
          key={value}
          type="button"
          aria-pressed={selected}
          onClick={() => setPreference(value)}
          className={`relative grid min-h-[92px] content-start justify-items-start gap-1.5 rounded-2xl border p-3 text-left transition ${
            selected
              ? 'border-[#438666] bg-[#edf5ed] text-[#314c35] ring-2 ring-[#438666]/15'
              : 'border-[#e5e9e2] bg-white text-[#62766b] hover:bg-[#f7faf6]'
          }`}
        >
          <Icon size={17} aria-hidden="true" />
          <span className="text-xs font-semibold">{label}</span>
          <span className="text-[10px] leading-4 opacity-75">{description}</span>
          {selected && <Check size={14} aria-hidden="true" className="absolute right-2.5 top-2.5 text-[#438666]" />}
        </button>
      })}
    </div>
  </fieldset>
}
