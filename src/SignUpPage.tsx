import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check, Lock, MapPin, Smartphone, UserRound } from 'lucide-react'
import { supabase } from '@/lib/supabase'

const inputClass = 'h-10 w-full rounded-xl border border-[#e2e9e1] bg-[#fffefa] px-3 text-sm text-[#314c35] outline-none transition placeholder:text-[#a3aea7] focus:border-[#83a98c] focus:ring-2 focus:ring-[#83a98c]/15'
const labelClass = 'grid min-w-0 gap-1 text-xs font-medium text-[#5d7165]'
const sectionCardClass = 'rounded-2xl border border-[#e9ece5] bg-[#fafbf8] p-3.5 sm:p-4'
const requiredMark = <span className="ml-0.5 text-[#d97818]" aria-hidden="true">*</span>
const googleSignupDraftKey = 'immy-drinks-google-signup-draft'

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
  const [addAddress, setAddAddress] = useState(() => window.innerHeight > 700)
  const [neighborhood, setNeighborhood] = useState<'Nasser Road' | 'Nkrumah' | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [existingEmail, setExistingEmail] = useState('')
  const [existingUser, setExistingUser] = useState(false)
  const [existingMetadata, setExistingMetadata] = useState<Record<string, unknown>>({})
  const [accountMode, setAccountMode] = useState<'signup' | 'signin'>('signup')
  const [slideDirection, setSlideDirection] = useState<'left' | 'right' | null>(null)
  const [emailInput, setEmailInput] = useState('')
  const [emailStatus, setEmailStatus] = useState<'idle' | 'checking' | 'exists' | 'available' | 'invalid'>('idle')
  const [passwordInput, setPasswordInput] = useState('')
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('')
  const [debouncedPassword, setDebouncedPassword] = useState('')
  const [debouncedConfirmPassword, setDebouncedConfirmPassword] = useState('')
  const [pendingPhone, setPendingPhone] = useState('')
  const [verificationCode, setVerificationCode] = useState('')
  const formRef = useRef<HTMLFormElement>(null)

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
            addAddress?: boolean
            neighborhood?: 'Nasser Road' | 'Nkrumah' | null
            building?: string
            floor?: string
            room?: string
          }
          const merged = { ...metadata }
          const fillIfMissing = (field: string, value: string | null | undefined) => {
            if (!String(merged[field] ?? '').trim() && value?.trim()) merged[field] = value.trim()
          }
          fillIfMissing('username', draft.username)
          fillIfMissing('delivery_phone', draft.phone ? normalizeUgandanPhone(draft.phone) : '')
          if (draft.addAddress) {
            fillIfMissing('delivery_neighborhood', draft.neighborhood)
            fillIfMissing('building_name', draft.building)
            fillIfMissing('floor', draft.floor)
            fillIfMissing('room_number', draft.room)
          }
          if (draft.addAddress !== undefined) setAddAddress(draft.addAddress)
          if (draft.neighborhood === 'Nasser Road' || draft.neighborhood === 'Nkrumah') setNeighborhood(draft.neighborhood)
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
      const savedNeighborhood = metadata.delivery_neighborhood
      if (savedNeighborhood === 'Nasser Road' || savedNeighborhood === 'Nkrumah') setNeighborhood(savedNeighborhood)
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
    const email = (existingUser ? existingEmail : '') || String(form.get(accountMode === 'signin' ? 'identifier' : 'email') ?? '').trim()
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
    if (addAddress && !neighborhood) {
      setError('Choose Nasser Road or Nkrumah for your delivery area.')
      return
    }
    setSaving(true)
    const profile = {
      ...existingMetadata,
      username,
      delivery_phone: phone,
      delivery_neighborhood: addAddress ? neighborhood : null,
      building_name: addAddress ? String(form.get('building') ?? '').trim() : null,
      floor: addAddress ? String(form.get('floor') ?? '').trim() : null,
      room_number: addAddress ? String(form.get('room') ?? '').trim() : null,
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
        setMessage('Check your email to confirm your account. Your delivery details will be ready when you sign in.')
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
        addAddress,
        neighborhood,
        building: String(form.get('building') ?? '').trim(),
        floor: String(form.get('floor') ?? '').trim(),
        room: String(form.get('room') ?? '').trim(),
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
    const trimmed = emailInput.trim().toLowerCase()
    if (!trimmed) return
    let active = true
    const timer = window.setTimeout(async () => {
      if (!active) return
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
        setEmailStatus('invalid')
        return
      }
      if (!supabase) return
      setEmailStatus('checking')
      try {
        const { data, error: rpcError } = await supabase.rpc('check_email_exists', { email_input: trimmed })
        if (!active) return
        if (rpcError) {
          setEmailStatus('idle')
          return
        }
        setEmailStatus(data ? 'exists' : 'available')
      } catch {
        if (active) setEmailStatus('idle')
      }
    }, 500)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [emailInput, accountMode, existingUser])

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
    setEmailInput('')
    setEmailStatus('idle')
    setPasswordInput('')
    setConfirmPasswordInput('')
    setDebouncedPassword('')
    setDebouncedConfirmPassword('')
    setError('')
    setMessage('')
  }

  const passwordStrength = debouncedPassword ? evaluatePassword(debouncedPassword) : null
  const passwordsMatch = debouncedConfirmPassword.length > 0 && debouncedPassword.length > 0
    ? debouncedPassword === debouncedConfirmPassword
    : null

  return (
    <div className="flex min-h-dvh items-start justify-center bg-[#0d281a] px-3 py-3 text-[#26352a] sm:items-center sm:p-5 lg:p-6">
      <main className="mx-auto grid w-full max-w-[1140px] overflow-hidden rounded-[24px] bg-[#fffdf9] shadow-[0_28px_90px_rgba(0,0,0,.28)] sm:rounded-[28px] lg:h-[calc(100dvh-48px)] lg:min-h-0 lg:grid-cols-[0.92fr_1.08fr]">
        <aside className="relative order-1 hidden min-h-0 overflow-hidden bg-[#e8ead0] lg:block" aria-label="Freshly blended smoothies">
          <img src="/auth-smoothies.jpg" alt="Colourful freshly blended smoothies with fruit" className="absolute inset-0 h-full w-full object-cover object-center" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#1e3825]/35 to-transparent" />
        </aside>

        <section className="auth-scroll-panel order-2 flex min-h-0 min-w-0 flex-col overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-4 sm:px-8 sm:py-6 lg:py-3">
          <div className="auth-scroll-content mx-auto my-auto w-full max-w-[500px] py-1">
            <header className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#e9ece5] pb-3.5">
              <a href="/" className="flex items-center gap-2 text-[#2c4934]" aria-label="Immy Drinks home">
                <img src="/immy-drinks-logo.png" alt="" className="size-9 object-contain" />
                <span className="font-heading text-base font-semibold tracking-tight">Immy Drinks</span>
              </a>

              {!existingUser && !pendingPhone && (
                <div className="inline-flex rounded-full border border-[#e9ece5] bg-[#f4f8f1] p-1" role="tablist" aria-label="Account action">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={accountMode === 'signup'}
                    onClick={() => switchMode('signup')}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${accountMode === 'signup' ? 'bg-[#176b3a] text-white' : 'text-[#5d7165] hover:text-[#214b31]'}`}
                  >
                    Create account
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={accountMode === 'signin'}
                    onClick={() => switchMode('signin')}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${accountMode === 'signin' ? 'bg-[#176b3a] text-white' : 'text-[#5d7165] hover:text-[#214b31]'}`}
                  >
                    Sign in
                  </button>
                </div>
              )}
            </header>

            <h1 className="mb-4 font-heading text-xl font-semibold tracking-tight text-[#214b31]">
              {pendingPhone ? 'Verify your phone' : existingUser ? 'Delivery details' : accountMode === 'signin' ? 'Welcome back' : 'Create your account'}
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
                    <label className={labelClass}>
                      <span className="flex items-center justify-between gap-2">
                        <span>Email <span className="font-normal text-[#9aa69e]">(Optional)</span></span>
                        {emailStatus === 'checking' && <span className="text-[11px] font-normal text-[#89978e]">Checking…</span>}
                        {emailStatus === 'available' && <span className="text-[11px] font-medium text-[#4f7758]">Available</span>}
                        {emailStatus === 'invalid' && <span className="text-[11px] font-normal text-[#9b5140]">Invalid email</span>}
                      </span>
                      <input
                        name="email"
                        type="email"
                        autoComplete="email"
                        value={emailInput}
                        onChange={(event) => {
                          const next = event.target.value
                          setEmailInput(next)
                          setEmailStatus('idle')
                        }}
                        placeholder="you@example.com"
                        className={inputClass}
                      />
                      {emailStatus === 'exists' && (
                        <span className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-[#9b5140]">
                          <span>Email already registered.</span>
                          <button type="button" onClick={() => switchMode('signin')} className="font-semibold text-[#176b3a] hover:underline">
                            Sign in instead
                          </button>
                        </span>
                      )}
                    </label>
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

                {(existingUser || accountMode === 'signup') && (
                  <div className={sectionCardClass}>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span className="grid size-6 place-items-center rounded-lg bg-[#e7f1e8] text-[#438666]"><MapPin size={14} /></span>
                        <h2 className="text-xs font-semibold text-[#314c35]">Delivery address</h2>
                      </div>
                      <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs text-[#62766b]">
                        <input type="checkbox" checked={!addAddress} onChange={(event) => setAddAddress(!event.target.checked)} className="size-3.5 accent-[#176b3a]" />
                        Do it later
                      </label>
                    </div>

                    {addAddress && (
                      <div className="mt-3 grid gap-2.5 border-t border-[#e9ece5] pt-3">
                        <fieldset>
                          <legend className="mb-1.5 text-xs font-medium text-[#5d7165]">Street{requiredMark}</legend>
                          <div className="grid grid-cols-2 gap-2">
                            {(['Nasser Road', 'Nkrumah'] as const).map((street) => (
                              <button
                                key={street}
                                type="button"
                                onClick={() => setNeighborhood(street)}
                                aria-pressed={neighborhood === street}
                                className={`h-9 rounded-xl border px-3 text-xs font-medium transition ${neighborhood === street ? 'border-[#8ab39a] bg-[#f4f8f1] text-[#286849]' : 'border-[#e9ece5] bg-[#fffefa] text-[#62766b] hover:bg-[#f7f8f4]'}`}
                              >
                                {street}
                              </button>
                            ))}
                          </div>
                        </fieldset>
                        <div className="grid grid-cols-1 min-[520px]:grid-cols-3 gap-2">
                          <label className={labelClass}>
                            <span>Building{requiredMark}</span>
                            <input name="building" required={addAddress} defaultValue={String(existingMetadata.building_name ?? '')} placeholder="Building" className={inputClass + ' h-9 px-2.5 text-xs'} />
                          </label>
                          <label className={labelClass}>
                            <span>Floor{requiredMark}</span>
                            <input name="floor" required={addAddress} defaultValue={String(existingMetadata.floor ?? '')} placeholder="Floor" className={inputClass + ' h-9 px-2.5 text-xs'} />
                          </label>
                          <label className={labelClass}>
                            <span>Room{requiredMark}</span>
                            <input name="room" required={addAddress} defaultValue={String(existingMetadata.room_number ?? '')} placeholder="Room" className={inputClass + ' h-9 px-2.5 text-xs'} />
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {error && <p role="alert" className="rounded-xl bg-[#fff1ed] px-3.5 py-2.5 text-xs text-[#9b5140]">{error}</p>}
                {message && <p role="status" className="rounded-xl bg-[#edf5ed] px-3.5 py-2.5 text-xs leading-relaxed text-[#4f7758]">{message}</p>}

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#176b3a] px-6 text-sm font-semibold text-white transition hover:bg-[#12542e] disabled:opacity-60"
                >
                  {saving ? 'Saving…' : <><Check size={15} />{existingUser ? 'Save delivery details' : accountMode === 'signin' ? 'Sign in' : 'Create account'}</>}
                </button>
              </form>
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
