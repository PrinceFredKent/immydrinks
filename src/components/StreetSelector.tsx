import { Check, MapPin } from 'lucide-react'

export type DeliveryStreet = 'Nasser Road' | 'Nkrumah'

const streets: { value: DeliveryStreet; label: string }[] = [
  { value: 'Nasser Road', label: 'Nasser' },
  { value: 'Nkrumah', label: 'Nkrumah' },
]

export default function StreetSelector({ value, onChange }: {
  value: string | null | undefined
  onChange: (street: DeliveryStreet) => void
}) {
  return <div className="grid grid-cols-2 gap-2.5">
    {streets.map((street) => {
      const selected = value === street.value
      return <button
        key={street.value}
        type="button"
        onClick={() => onChange(street.value)}
        aria-pressed={selected}
        className={`flex min-h-14 min-w-0 items-center gap-2 rounded-2xl border px-2.5 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#438666] sm:gap-3 sm:px-3.5 ${selected ? 'border-[#438666] bg-[#e7f2e9] text-[#1e6840] shadow-[0_0_0_2px_rgba(67,134,102,.14)]' : 'border-[#dce5dc] bg-white text-[#526b5b] hover:border-[#9cbea4] hover:bg-[#f6faf5]'}`}
      >
        <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${selected ? 'bg-[#176b3a] text-white' : 'bg-[#eef4ed] text-[#66866f]'}`}><MapPin size={17} /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-semibold sm:text-sm">{street.label}</span>
          <span className={`mt-0.5 block text-[9px] sm:text-[10px] ${selected ? 'text-[#4a7758]' : 'text-[#87958c]'}`}>Delivery street</span>
        </span>
        <span className={`grid size-5 shrink-0 place-items-center rounded-full border ${selected ? 'border-[#176b3a] bg-[#176b3a] text-white' : 'border-[#cbd8cc] bg-white text-transparent'}`}><Check size={12} strokeWidth={3} /></span>
      </button>
    })}
  </div>
}
