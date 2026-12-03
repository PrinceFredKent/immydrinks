import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'
import type { CSSProperties } from 'react'

export type SelectOption = { value: string; label: string }

type ResponsiveSelectProps = {
  value: string
  options: SelectOption[]
  onChange: (value: string) => void
  ariaLabel: string
  className?: string
  disabled?: boolean
}

export default function ResponsiveSelect({ value, options, onChange, ariaLabel, className = '', disabled = false }: ResponsiveSelectProps) {
  const [open, setOpen] = useState(false)
  const [closing, setClosing] = useState(false)
  const [position, setPosition] = useState({ top: 0, left: 0, width: 240 })
  const triggerRef = useRef<HTMLButtonElement>(null)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])
  const closeTimer = useRef<number | undefined>(undefined)
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value))
  const selected = options[selectedIndex]

  const show = () => {
    const rect = triggerRef.current?.getBoundingClientRect()
    if (rect) {
      const width = Math.min(360, Math.max(220, rect.width))
      const height = Math.min(360, options.length * 52 + 72)
      const top = window.innerHeight - rect.bottom < height + 20 ? Math.max(12, rect.top - height - 8) : rect.bottom + 8
      setPosition({ top, left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)), width })
    }
    setOpen(true)
  }

  const dismiss = useCallback(() => {
    if (!open || closing) return
    setClosing(true)
    closeTimer.current = window.setTimeout(() => {
      setOpen(false)
      setClosing(false)
      triggerRef.current?.focus()
    }, 190)
  }, [closing, open])

  useEffect(() => () => { if (closeTimer.current) window.clearTimeout(closeTimer.current) }, [])
  useEffect(() => {
    if (!open || closing) return
    const oldOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const timer = window.setTimeout(() => optionRefs.current[selectedIndex]?.focus(), 20)
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); dismiss() }
      else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const activeIndex = optionRefs.current.findIndex((option) => option === document.activeElement)
        const direction = event.key === 'ArrowDown' ? 1 : -1
        const nextIndex = (Math.max(activeIndex, 0) + direction + options.length) % options.length
        optionRefs.current[nextIndex]?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(timer)
      document.body.style.overflow = oldOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, closing, selectedIndex, options.length, dismiss])

  const menu = open && createPortal(<div className={`responsive-select-overlay${closing ? ' is-closing' : ''}`} onMouseDown={(event) => { if (event.target === event.currentTarget) dismiss() }}>
    <section className="responsive-select-panel" style={{ '--select-top': `${position.top}px`, '--select-left': `${position.left}px`, '--select-width': `${position.width}px` } as CSSProperties} role="dialog" aria-modal="true" aria-label={ariaLabel}>
      <div className="responsive-select-heading"><span className="responsive-select-handle" aria-hidden="true" /><p>{ariaLabel}</p><button type="button" onClick={dismiss} aria-label="Close options">Done</button></div>
      <div className="responsive-select-options" role="listbox" aria-label={ariaLabel}>
        {options.map((option, index) => <button key={option.value} ref={(node) => { optionRefs.current[index] = node }} type="button" role="option" aria-selected={option.value === value} className={`responsive-select-option${option.value === value ? ' is-selected' : ''}`} onClick={() => { onChange(option.value); dismiss() }}>
          <span>{option.label}</span>{option.value === value && <Check size={17} />}
        </button>)}
      </div>
    </section>
  </div>, document.body)

  return <>
    <button ref={triggerRef} type="button" aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open} disabled={disabled} onClick={show} className={`responsive-select-trigger ${className}`}>
      <span className="truncate">{selected?.label ?? 'Select'}</span><ChevronDown size={15} className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
    </button>
    {menu}
  </>
}
