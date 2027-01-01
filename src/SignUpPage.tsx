import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check, Lock, Smartphone, UserRound } from 'lucide-react'
import { supabase } from '@/lib/supabase'

const inputClass = 'h-10 w-full rounded-xl border border-[#e2e9e1] bg-[#fffefa] px-3 text-sm text-[#314c35] outline-none transition placeholder:text-[#a3aea7] focus:border-[#83a98c] focus:ring-2 focus:ring-[#83a98c]/15'
const labelClass = 'grid min-w-0 gap-1 text-xs font-medium text-[#5d7165]'
const sectionCardClass = 'rounded-2xl border border-[#e9ece5] bg-[#fafbf8] p-3.5 sm:p-4'
const requiredMark = <span className="ml-0.5 text-[#d97818]" aria-hidden="true">*</span>
const googleSignupDraftKey = 'immy-drinks-google-signup-draft'
const drinks = [
  ['auth-drink-1.webp', 'Creamy smoothie'],
  ['auth-drink-2.webp', 'Orange mango smoothie with citrus'],
  ['auth-drink-3.webp', 'Mango and berry layered smoothie'],
  ['auth-drink-4.webp', 'Passion fruit mango smoothie'],
  ['auth-drink-5.webp', 'Mango smoothie with fresh mango'],
  ['auth-drink-6.webp', 'Creamy vanilla smoothie'],
]

function authDestination() {
  const next = new URLSearchParams(window.location.search).get('next')
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/signup')) return '/'
  return next
}

function normalizeUgandanPhone(value: string) {
  const compact = value.trim().replace(/[\s()-]/g, '')
  if (compact.startsWith('+')) return `+${compact.slice(1).replace(/\D/g, '')}`
  const digits = compact.replace(/\D/g, '')
  if (digits.startsWith('256')) return `+${digits}`
  if (digits.startsWith('0')) return `+256${digits.slice(1)}`
  return `+256${digits}`
}

function formatDisplayName(value: string) {
  return value.trim().replace(/[_]+/g, ' ').replace(/\s+/g, ' ').toLocaleLowerCase()
    .replace(/(^|[\s'-])(\p{L})/gu, (_match, boundary: string, letter: string) => `${boundary}${letter.toLocaleUpperCase()}`)
}

function authErrorMessage(error: unknown) {
  if (error instanceof TypeError && /fetch/i.test(error.message)) {
    return 'Could not reach the sign-in service. Check your connection and try again. If this keeps happening, the Supabase project URL or its SSL certificate needs to be checked.'
  }
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}

function evaluatePassword(password: string): { level: 'weak' | 'fair' | 'strong'; label: string; bars: 1 | 2 | 3 } {
  if (password.length < 8) return { level: 'weak', label: 'Too short (8+ characters)', bars: 1 }
  let score = 0
  if (password.length >= 10) score += 1
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1
  if (/\d/.test(password)) score += 1
  if (/[^A-Za-z0-9]/.test(password)) score += 1
  if (score <= 1) return { level: 'weak', label: 'Weak — add numbers or symbols', bars: 1 }
  if (score <= 2) return { level: 'fair', label: 'Fair password', bars: 2 }
  return { level: 'strong', label: 'Strong password', bars: 3 }
}

export default function SignUpPage() {
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [existingEmail, setExistingEmail] = useState('')
  const [existingUser, setExistingUser] = useState(false)
  const [existingMetadata, setExistingMetadata] = useState<Record<string, unknown>>({})
  const [accountMode, setAccountMode] = useState<'signup' | 'signin'>('signin')
  const [slideDirection, setSlideDirection] = useState<'left' | 'right' | null>(null)
  const [passwordInput, setPasswordInput] = useState('')
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('')
  const [debouncedPassword, setDebouncedPassword] = useState('')
  const [debouncedConfirmPassword, setDebouncedConfirmPassword] = useState('')
  const [pendingPhone, setPendingPhone] = useState('')
  const [verificationCode, setVerificationCode] = useState('')
  const [activeDrink, setActiveDrink] = useState(0)
  const swipeStartX = useRef<number | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  useEffect(() => {
    const timer = window.setInterval(() => setActiveDrink((current) => (current + 1) % drinks.length), 5000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    let active = true
    async function loadAuthenticatedProfile() {
      if (!supabase) return
      const { data, error: sessionError } = await supabase.auth.getSession()
      if (sessionError) {
        if (active) setError(sessionError.message)
        return
      }
      const user = data.session?.user
      if (!active || !user) return

      let metadata: Record<string, unknown> = { ...(user.user_metadata ?? {}) }
      let restoredDraft = false
      let profileSyncFailed = false
      const rawDraft = sessionStorage.getItem(googleSignupDraftKey)
      if (rawDraft) {
        try {
          const draft = JSON.parse(rawDraft) as {
            username?: string
            phone?: string
          }
          const merged = { ...metadata }
          const fillIfMissing = (field: string, value: string | null | undefined) => {
            if (!String(merged[field] ?? '').trim() && value?.trim()) merged[field] = value.trim()
          }
          fillIfMissing('username', draft.username)
          fillIfMissing('delivery_phone', draft.phone ? normalizeUgandanPhone(draft.phone) : '')
          if (JSON.stringify(merged) !== JSON.stringify(metadata)) {
            const { data: updated, error: updateError } = await supabase.auth.updateUser({ data: merged })
            if (updateError) {
              profileSyncFailed = true
              setError(`We signed you in, but couldn’t restore the details you entered: ${updateError.message}`)
            }
            else {
              metadata = { ...(updated.user.user_metadata ?? merged) }
              restoredDraft = true
            }
          } else {
            restoredDraft = true
          }
        } catch {
          // Ignore an invalid session draft and continue with the saved account profile.
          restoredDraft = true
        }
        if (restoredDraft) sessionStorage.removeItem(googleSignupDraftKey)
      }

      if (!active) return
      setExistingUser(true)
      setExistingEmail(user.email ?? '')
      const profileName = [metadata.full_name, metadata.name, metadata.display_name]
        .find((value): value is string => typeof value === 'string' && value.trim().length > 0)
      const emailName = (user.email ?? '').split('@')[0].replace(/[._-]+/g, ' ')
      const suggestedName = formatDisplayName(String(metadata.username || profileName || emailName))
      const savedUsername = formatDisplayName(String(metadata.username || suggestedName))
      if (!metadata.username && savedUsername) {
        const { data: updated, error: updateError } = await supabase.auth.updateUser({ data: { ...metadata, username: savedUsername } })
        if (!updateError) metadata = { ...(updated.user.user_metadata ?? metadata), username: savedUsername }
        else {
          profileSyncFailed = true
          setError(`We signed you in, but couldn’t save your profile name: ${updateError.message}`)
        }
      }
      setExistingMetadata({ ...metadata, username: savedUsername })
      const params = new URLSearchParams(window.location.search)
      if ((params.get('oauth') === 'google' || params.get('oauth') === 'callback') && !profileSyncFailed) window.location.replace(authDestination())
    }
    void loadAuthenticatedProfile()
    return () => { active = false }
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (!supabase) {
      setError('Supabase is not configured. Add your project URL and publishable key to .env.local.')
      return
    }
    const form = new FormData(event.currentTarget)
    const email = (existingUser ? existingEmail : '') || (accountMode === 'signin' ? String(form.get('identifier') ?? '').trim() : '')
    const password = String(form.get('password') ?? '')
    const confirmPassword = String(form.get('confirm_password') ?? '')
    const phoneInput = String(form.get('phone') ?? '').trim()
    const phone = phoneInput ? normalizeUgandanPhone(phoneInput) : ''
    const username = formatDisplayName(String(form.get('username') ?? ''))
    if ((existingUser || accountMode === 'signup') && (username.length < 3 || username.length > 24)) {
      setError('Name must be 3–24 characters.')
      return
    }
    if (accountMode === 'signin' && !existingUser) {
      setSaving(true)
      try {
        const credentials = email.includes('@') ? { email, password } : { phone: normalizeUgandanPhone(email), password }
        const { error: signinError } = await supabase.auth.signInWithPassword(credentials)
        if (signinError) {
          setError(authErrorMessage(signinError))
          return
        }
        window.location.assign(authDestination())
      } catch (authError) {
        setError(authErrorMessage(authError))
      } finally {
        setSaving(false)
      }
      return
    }
    if (accountMode === 'signup' && !existingUser && password !== confirmPassword) {
      setError('Your passwords do not match.')
      return
    }
    setSaving(true)
    const profile = {
      ...existingMetadata,
      username,
      delivery_phone: phone,
    }
    try {
      const result = existingUser
        ? await supabase.auth.updateUser({ data: profile })
        : email
          ? await supabase.auth.signUp({ email, password, options: { data: profile, emailRedirectTo: `${window.location.origin}/signup?oauth=callback&next=${encodeURIComponent(authDestination())}` } })
          : await supabase.auth.signUp({ phone, password, options: { data: profile } })
      if (result.error) {
        setError(authErrorMessage(result.error))
        return
      }
      if (existingUser || ('session' in result.data && result.data.session)) {
        window.location.assign(authDestination())
        return
      }
      if (!email) {
        setPendingPhone(phone)
        setMessage(`We sent a verification code to ${phone}. Enter it below to finish creating your account.`)
      } else {
        setMessage('Check your email to confirm your account. You can add your delivery address when you place your first order.')
      }
    } catch (authError) {
      setError(authErrorMessage(authError))
    } finally {
      setSaving(false)
    }
  }

  async function verifyPhone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setError('')
    setSaving(true)
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({ phone: pendingPhone, token: verificationCode.trim(), type: 'sms' })
      if (verifyError) {
        setError(authErrorMessage(verifyError))
        return
      }
      window.location.assign(authDestination())
    } catch (authError) {
      setError(authErrorMessage(authError))
    } finally {
      setSaving(false)
    }
  }

  async function signInWithProvider(provider: 'google') {
    setError('')
    if (!supabase) {
      setError('Supabase is not configured. Add your project URL and publishable key to .env.local.')
      return
    }
    if (accountMode === 'signup' && formRef.current) {
      const form = new FormData(formRef.current)
      sessionStorage.setItem(googleSignupDraftKey, JSON.stringify({
        username: String(form.get('username') ?? '').trim(),
        phone: String(form.get('phone') ?? '').trim(),
      }))
    }
    setSaving(true)
    try {
      const { error: providerError } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${window.location.origin}/signup?oauth=google&next=${encodeURIComponent(authDestination())}` },
      })
      if (providerError) throw providerError
    } catch (authError) {
      setSaving(false)
      sessionStorage.removeItem(googleSignupDraftKey)
      setError(authErrorMessage(authError))
    }
  }

  useEffect(() => {
    if (existingUser || accountMode !== 'signup') return
    if (!passwordInput && !confirmPasswordInput) return
    const timer = window.setTimeout(() => {
      setDebouncedPassword(passwordInput)
      setDebouncedConfirmPassword(confirmPasswordInput)
    }, 400)
    return () => window.clearTimeout(timer)
  }, [passwordInput, confirmPasswordInput, accountMode, existingUser])

  const switchMode = (mode: 'signup' | 'signin') => {
    if (mode !== accountMode) {
      setSlideDirection(mode === 'signin' ? 'right' : 'left')
    }
    setAccountMode(mode)
    setPasswordInput('')
    setConfirmPasswordInput('')
    setDebouncedPassword('')
    setDebouncedConfirmPassword('')
    setError('')
    setMessage('')
  }

  const moveDrink = (direction: -1 | 1) => {
    setActiveDrink((current) => (current + direction + drinks.length) % drinks.length)
  }

  const passwordStrength = debouncedPassword ? evaluatePassword(debouncedPassword) : null
  const passwordsMatch = debouncedConfirmPassword.length > 0 && debouncedPassword.length > 0
    ? debouncedPassword === debouncedConfirmPassword
    : null

  return (
    <div className="flex min-h-dvh flex-col bg-[#0d281a] text-[#26352a]">
      <main className="mx-auto flex h-dvh min-h-0 w-full max-w-[560px] flex-col">
        <div
          className="relative flex min-h-[270px] flex-1 touch-pan-y items-center justify-center overflow-hidden px-3 pb-5 pt-4 sm:min-h-[310px]"
          role="region"
          aria-label="Featured Immy Drinks"
          aria-roledescription="carousel"
          onTouchStart={(event) => { swipeStartX.current = event.touches[0]?.clientX ?? null }}
          onTouchEnd={(event) => {
            const start = swipeStartX.current
            const end = event.changedTouches[0]?.clientX
            swipeStartX.current = null
            if (start !== null && end !== undefined && Math.abs(end - start) > 45) moveDrink(end < start ? 1 : -1)
          }}
        >
          {drinks.map(([src, alt], index) => {
            const clockwiseOffset = (index - activeDrink + drinks.length) % drinks.length
            const offset = clockwiseOffset > drinks.length / 2 ? clockwiseOffset - drinks.length : clockwiseOffset
            const distance = Math.abs(offset)
            return (
              <div
                key={src}
                aria-hidden={offset !== 0}
                className={`absolute left-1/2 overflow-hidden rounded-[24px] border border-white/60 bg-white shadow-[0_16px_36px_rgba(0,0,0,.28)] transition-[transform,opacity,width,height] duration-700 ease-[cubic-bezier(.22,.8,.25,1)] ${offset === 0 ? 'h-[min(36dvh,290px)] w-[min(58vw,210px)] sm:w-[220px]' : 'h-[min(29dvh,235px)] w-[min(40vw,155px)] sm:w-[165px]'}`}
                style={{
                  zIndex: 10 - distance,
                  opacity: distance === 0 ? 1 : distance === 1 ? 0.68 : 0,
                  pointerEvents: distance > 1 ? 'none' : undefined,
                  transform: `translateX(calc(-50% + ${offset * 148}px)) scale(${distance === 0 ? 1 : distance === 1 ? 0.92 : 0.72}) rotate(${offset * 5}deg)`,
                }}
              >
                <img src={`/${src}`} alt={offset === 0 ? alt : ''} className="h-full w-full object-cover object-center" />
              </div>
            )
          })}
          <button type="button" onClick={() => moveDrink(-1)} aria-label="Previous drink" className="absolute left-3 top-1/2 z-20 grid size-12 -translate-y-1/2 place-items-center rounded-full border border-white/25 bg-[#214b31]/80 text-2xl text-white shadow-lg backdrop-blur transition hover:bg-[#176b3a]">‹</button>
          <button type="button" onClick={() => moveDrink(1)} aria-label="Next drink" className="absolute right-3 top-1/2 z-20 grid size-12 -translate-y-1/2 place-items-center rounded-full border border-white/25 bg-[#214b31]/80 text-2xl text-white shadow-lg backdrop-blur transition hover:bg-[#176b3a]">›</button>
        </div>

        <section className="auth-scroll-panel mt-auto flex min-h-0 min-w-0 flex-col overflow-x-hidden overflow-y-auto overscroll-contain rounded-t-[30px] bg-[#fffdf9] px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-5 shadow-[0_-18px_55px_rgba(0,0,0,.18)] sm:rounded-t-[34px] sm:px-9 sm:pt-6">
          <div className="auth-scroll-content mx-auto w-full max-w-[430px]">
            <header className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#e9ece5] pb-3.5">
              <a href="/" className="flex items-center gap-2 text-[#2c4934]" aria-label="Immy Drinks home">
                <img src="/immy-drinks-logo.png" alt="" className="size-9 object-contain" />
                <span className="font-heading text-base font-semibold tracking-tight">Immy Drinks</span>
              </a>

            </header>

            <h1 className="mb-4 font-heading text-xl font-semibold tracking-tight text-[#214b31]">
              {pendingPhone ? 'Verify your phone' : existingUser ? 'Finish your profile' : accountMode === 'signin' ? 'Welcome back!' : 'Create your account'}
            </h1>

            {!existingUser && !pendingPhone && (
              <div className="mb-3.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => signInWithProvider('google')}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[#e5e9e2] bg-white text-xs font-medium text-[#40574a] transition hover:bg-[#f7f8f4] disabled:opacity-50"
                >
                  <span className="font-bold text-[#4285f4]">G</span>
                  Continue with Google
                </button>
                <div className="mt-3 flex items-center gap-3 text-[11px] text-[#9aa69e]">
                  <span className="h-px flex-1 bg-[#e9ece5]" />
                  <span>or</span>
                  <span className="h-px flex-1 bg-[#e9ece5]" />
                </div>
              </div>
            )}

            {!pendingPhone && (
              <form
                ref={formRef}
                key={`${existingUser}-${existingEmail}-${accountMode}`}
                onSubmit={submit}
                className={`grid grid-cols-1 gap-3 ${slideDirection === 'right' ? 'auth-slide-right' : slideDirection === 'left' ? 'auth-slide-left' : ''}`}
              >
                {existingUser ? (
                  <div className={sectionCardClass}>
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="grid size-6 place-items-center rounded-lg bg-[#e7f1e8] text-[#438666]"><UserRound size={14} /></span>
                        <h2 className="text-xs font-semibold text-[#314c35]">Contact</h2>
                      </div>
                      <span className="truncate text-[11px] text-[#89978e]">{existingEmail || String(existingMetadata.delivery_phone ?? '')}</span>
                    </div>
                    <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-2.5">
                      <label className={labelClass}>
                        <span>Name{requiredMark}</span>
                        <input name="username" required minLength={3} maxLength={24} title="Your name is formatted with normal spacing and capitalization." autoComplete="username" defaultValue={String(existingMetadata.username ?? '')} placeholder="Your name" className={inputClass} />
                      </label>
                      <label className={labelClass}>
                        <span>Phone{requiredMark}</span>
                        <input name="phone" type="tel" required autoComplete="tel" defaultValue={String(existingMetadata.delivery_phone ?? '')} placeholder="0770 000 000" className={inputClass} />
                      </label>
                    </div>
                  </div>
                ) : accountMode === 'signup' ? (
                  <div className={sectionCardClass + ' grid gap-3'}>
                    <div className="flex items-center gap-2">
                      <span className="grid size-6 place-items-center rounded-lg bg-[#e7f1e8] text-[#438666]"><UserRound size={14} /></span>
                      <h2 className="text-xs font-semibold text-[#314c35]">Account</h2>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className={labelClass}>
                        <span>Name{requiredMark}</span>
                        <input name="username" required minLength={3} maxLength={24} title="Your name is formatted with normal spacing and capitalization." autoComplete="username" placeholder="Your name" className={inputClass} />
                      </label>
                      <label className={labelClass}>
                        <span>Phone{requiredMark}</span>
                        <input name="phone" type="tel" required autoComplete="tel" placeholder="0770 000 000" className={inputClass} />
                      </label>
                    </div>
                    <div className="grid gap-2 border-t border-[#e9ece5] pt-3">
                      <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-2.5">
                        <label className={labelClass}>
                          <span>Password{requiredMark}</span>
                          <input
                            name="password"
                            type="password"
                            required
                            minLength={8}
                            autoComplete="new-password"
                            value={passwordInput}
                            onChange={(event) => {
                              const next = event.target.value
                              setPasswordInput(next)
                              if (!next) setDebouncedPassword('')
                            }}
                            placeholder="8+ characters"
                            className={inputClass}
                          />
                        </label>
                        <label className={labelClass}>
                          <span>Confirm{requiredMark}</span>
                          <input
                            name="confirm_password"
                            type="password"
                            required
                            minLength={8}
                            autoComplete="new-password"
                            value={confirmPasswordInput}
                            onChange={(event) => {
                              const next = event.target.value
                              setConfirmPasswordInput(next)
                              if (!next) setDebouncedConfirmPassword('')
                            }}
                            placeholder="Re-enter"
                            className={inputClass}
                          />
                        </label>
                      </div>
                      {(passwordStrength || passwordsMatch !== null) && (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          {passwordStrength ? (
                            <div className="flex items-center gap-2">
                              <div className="flex gap-1" aria-hidden="true">
                                {[1, 2, 3].map((bar) => (
                                  <span
                                    key={bar}
                                    className={`h-1 w-4 rounded-full transition-colors ${
                                      bar <= passwordStrength.bars
                                        ? passwordStrength.level === 'weak'
                                          ? 'bg-[#d97818]'
                                          : passwordStrength.level === 'fair'
                                            ? 'bg-[#6b9b76]'
                                            : 'bg-[#176b3a]'
                                        : 'bg-[#e9ece5]'
                                    }`}
                                  />
                                ))}
                              </div>
                              <span className={passwordStrength.level === 'weak' ? 'text-[#9b5140]' : 'text-[#4f7758]'}>
                                {passwordStrength.label}
                              </span>
                            </div>
                          ) : <span />}
                          {passwordsMatch !== null && (
                            <span className={passwordsMatch ? 'text-[#4f7758]' : 'text-[#9b5140]'}>
                              {passwordsMatch ? 'Passwords match' : 'Passwords don’t match'}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className={sectionCardClass + ' grid gap-3'}>
                    <div className="flex items-center gap-2">
                      <span className="grid size-6 place-items-center rounded-lg bg-[#e7f1e8] text-[#438666]"><Lock size={14} /></span>
                      <h2 className="text-xs font-semibold text-[#314c35]">Credentials</h2>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <label className={labelClass}>
                        <span>Email or phone{requiredMark}</span>
                        <input name="identifier" type="text" required autoComplete="username" placeholder="Email or phone" className={inputClass} />
                      </label>
                      <label className={labelClass}>
                        <span>Password{requiredMark}</span>
                        <input name="password" type="password" required autoComplete="current-password" placeholder="Password" className={inputClass} />
                      </label>
                    </div>
                  </div>
                )}

                {error && <p role="alert" className="rounded-xl bg-[#fff1ed] px-3.5 py-2.5 text-xs text-[#9b5140]">{error}</p>}
                {message && <p role="status" className="rounded-xl bg-[#edf5ed] px-3.5 py-2.5 text-xs leading-relaxed text-[#4f7758]">{message}</p>}

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#176b3a] px-6 text-sm font-semibold text-white transition hover:bg-[#12542e] disabled:opacity-60"
                >
                  {saving ? 'Saving…' : <><Check size={15} />{existingUser ? 'Save profile' : accountMode === 'signin' ? 'Sign in' : 'Create account'}</>}
                </button>
              </form>
            )}

            {!existingUser && !pendingPhone && (
              <p className="mt-5 text-center text-xs text-[#89978e]">
                {accountMode === 'signin' ? 'New here?' : 'Already have an account?'}{' '}
                <button type="button" onClick={() => switchMode(accountMode === 'signin' ? 'signup' : 'signin')} className="font-semibold text-[#176b3a] underline-offset-2 hover:underline">
                  {accountMode === 'signin' ? 'Create account' : 'Sign in'}
                </button>
              </p>
            )}

            {pendingPhone && error && <p role="alert" className="mb-3 rounded-xl bg-[#fff1ed] px-3.5 py-2.5 text-xs text-[#9b5140]">{error}</p>}
            {pendingPhone && (
              <form onSubmit={verifyPhone} className={sectionCardClass + ' grid gap-3'}>
                <div className="flex items-center gap-2">
                  <span className="grid size-6 place-items-center rounded-lg bg-[#e7f1e8] text-[#438666]"><Smartphone size={14} /></span>
                  <p className="text-xs text-[#5d7165]">Enter the 6-digit code sent to <span className="font-semibold">{pendingPhone}</span></p>
                </div>
                <label className={labelClass}>
                  <span>Verification code{requiredMark}</span>
                  <input required inputMode="numeric" autoComplete="one-time-code" value={verificationCode} onChange={(event) => setVerificationCode(event.target.value)} placeholder="000000" className={inputClass + ' text-center font-semibold tracking-[.35em]'} />
                </label>
                <button type="submit" disabled={saving} className="inline-flex h-11 items-center justify-center rounded-full bg-[#176b3a] px-6 text-sm font-semibold text-white transition hover:bg-[#12542e] disabled:opacity-60">
                  {saving ? 'Verifying…' : 'Verify number'}
                </button>
              </form>
            )}
          </div>
        </section>
      </main>
    </div>
  )
}
