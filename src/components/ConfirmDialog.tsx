import { useCallback, useEffect, useRef, useState } from 'react'
import { CircleAlert } from 'lucide-react'

type ConfirmDialogProps = {
  open: boolean
  eyebrow?: string
  title: string
  description: string
  confirmLabel: string
  cancelLabel?: string
  onConfirm: () => void
  onClose: () => void
}

export default function ConfirmDialog({
  open,
  eyebrow,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Go back',
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const [closing, setClosing] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  const cancelButtonRef = useRef<HTMLButtonElement>(null)
  const triggerRef = useRef<HTMLElement | null>(null)
  const closeTimerRef = useRef<number | null>(null)

  const requestClose = useCallback(() => {
    if (closing || !open) return
    setClosing(true)
    closeTimerRef.current = window.setTimeout(() => {
      setClosing(false)
      onClose()
      triggerRef.current?.focus()
    }, 190)
  }, [closing, onClose, open])

  const confirm = useCallback(() => {
    if (!open || closing) return
    onConfirm()
    requestClose()
  }, [closing, onConfirm, open, requestClose])

  useEffect(() => {
    if (open) triggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
  }, [open])

  useEffect(() => {
    if (!open && !closing) return
    const oldOverflow = document.body.style.overflow
    const focusTimer = open ? window.setTimeout(() => cancelButtonRef.current?.focus(), 0) : null
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        requestClose()
      }
      if (event.key !== 'Tab') return
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled])')
      if (!focusable?.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      if (focusTimer !== null) window.clearTimeout(focusTimer)
      document.body.style.overflow = oldOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, closing, requestClose])

  useEffect(() => () => {
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current)
  }, [])

  if (!open && !closing) return null

  return <div className={`confirm-dialog-overlay${closing ? ' is-closing' : ''}`} onMouseDown={(event) => { if (event.target === event.currentTarget) requestClose() }}>
    <div ref={dialogRef} role="alertdialog" aria-modal="true" aria-labelledby="confirm-dialog-title" aria-describedby="confirm-dialog-description" tabIndex={-1} className="confirm-dialog-panel">
      <span className="confirm-dialog-icon"><CircleAlert size={22} /></span>
      {eyebrow && <p className="confirm-dialog-eyebrow">{eyebrow}</p>}
      <h2 id="confirm-dialog-title">{title}</h2>
      <p id="confirm-dialog-description">{description}</p>
      <div className="confirm-dialog-actions">
        <button ref={cancelButtonRef} type="button" onClick={requestClose} className="confirm-dialog-keep">{cancelLabel}</button>
        <button type="button" onClick={confirm} className="confirm-dialog-confirm">{confirmLabel}</button>
      </div>
    </div>
  </div>
}
