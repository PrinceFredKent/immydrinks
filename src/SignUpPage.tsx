import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check, Eye, EyeOff, Lock, Smartphone, UserRound } from 'lucide-react'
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
  const [pendingEmail, setPendingEmail] = useState('')
  const [verificationCode, setVerificationCode] = useState('')
  const [emailSetupPending, setEmailSetupPending] = useState(false)
  const [passwordRecoveryStep, setPasswordRecoveryStep] = useState<'idle' | 'request' | 'sent' | 'new-password'>('idle')
  const [recoveryEmail, setRecoveryEmail] = useState('')
  const [recoveryPassword, setRecoveryPassword] = useState('')
  const [recoveryConfirmPassword, setRecoveryConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [activeDrink, setActiveDrink] = useState(0)
  const swipeStartX = useRef<number | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  useEffect(() => {
    const timer = window.setInterval(() => setActiveDrink((current) => (current + 1) % drinks.length), 5000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('password-reset') === '1') {
      setPasswordRecoveryStep('new-password')
    }
    if (!supabase) return
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setPasswordRecoveryStep('new-password')
    })
    return () => subscription.unsubscribe()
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
    const loginIdentifier = String(form.get('identifier') ?? '').trim()
    const password = String(form.get('password') ?? '')
    const confirmPassword = String(form.get('confirm_password') ?? '')
    const phoneInput = String(form.get('phone') ?? '').trim()
    const phone = phoneInput ? normalizeUgandanPhone(phoneInput) : ''
    const email = String(form.get('email') ?? '').trim().toLowerCase()
    const username = formatDisplayName(String(form.get('username') ?? ''))
    if ((existingUser || accountMode === 'signup') && (username.length < 3 || username.length > 24)) {
      setError('Name must be 3–24 characters.')
      return
    }
    if (accountMode === 'signin' && !existingUser) {
      const isEmail = loginIdentifier.includes('@')
      if (isEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(loginIdentifier)) {
        setError('Enter a valid email address or phone number.')
        return
      }
      if (!isEmail && loginIdentifier.replace(/\D/g, '').length < 9) {
        setError('Enter a valid email address or phone number.')
        return
      }
      setSaving(true)
      try {
        const credentials = isEmail
          ? { email: loginIdentifier.toLowerCase(), password }
          : { phone: normalizeUgandanPhone(loginIdentifier), password }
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
    if ((accountMode === 'signup' && !existingUser || (existingUser && !existingEmail)) && !email) {
      setError('Enter an email address for password recovery.')
      return
    }
    setSaving(true)
    const profile = {
      ...existingMetadata,
      username,
      delivery_phone: phone,
    }
    try {
      if (existingUser) {
        const { error: profileError } = await supabase.auth.updateUser({ data: profile })
        if (profileError) {
          setError(authErrorMessage(profileError))
          return
        }
        if (!existingEmail) {
          setPendingEmail(email)
          setEmailSetupPending(true)
          await attachRecoveryEmail(email)
          return
        }
        window.location.assign(authDestination())
        return
      }
      const result = await supabase.auth.signUp({ phone, password, options: { data: profile } })
      if (result.error) {
        setError(authErrorMessage(result.error))
        return
      }
      setPendingEmail(email)
      if (result.data.session) {
        setEmailSetupPending(true)
        await attachRecoveryEmail(email)
        return
      }
      setPendingPhone(phone)
      setMessage(`We sent a verification code to ${phone}. Enter it below to finish creating your account.`)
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
      setPendingPhone('')
      setEmailSetupPending(true)
      await attachRecoveryEmail(pendingEmail)
    } catch (authError) {
      setError(authErrorMessage(authError))
    } finally {
      setSaving(false)
    }
  }

  async function attachRecoveryEmail(email: string) {
    if (!supabase) return
    setError('')
    setMessage('')
    try {
      const { data, error: emailError } = await supabase.auth.updateUser({ email })
      if (emailError) throw emailError
      if (!data.user.email_confirmed_at) {
        setRecoveryEmail(email)
        setMessage(`We sent a confirmation email to ${email}. Confirm it to use this address for password recovery.`)
        return
      }
      window.location.assign(authDestination())
    } catch (emailError) {
      setRecoveryEmail(email)
      setError(authErrorMessage(emailError))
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

  async function startPasswordRecovery() {
    setError('')
    setMessage('')
    setRecoveryEmail('')
    setPasswordRecoveryStep('request')
  }

  async function requestPasswordRecovery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (!supabase) {
      setError('Supabase is not configured. Add your project URL and publishable key to .env.local.')
      return
    }
    const email = recoveryEmail.trim().toLowerCase()
    if (!email) {
      setError('Enter the email address linked to your account.')
      return
    }
    setSaving(true)
    try {
      const { error: recoveryError } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/signup?password-reset=1&next=${encodeURIComponent(authDestination())}`,
      })
      if (recoveryError) throw recoveryError
      setPasswordRecoveryStep('sent')
      setMessage(`We’ve sent a password reset link to ${email} if it’s linked to an Immy Drinks account. Check your inbox and spam folder.`)
    } catch (recoveryError) {
      setError(authErrorMessage(recoveryError))
    } finally {
      setSaving(false)
    }
  }

  async function updateRecoveredPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setError('')
    setMessage('')
    if (recoveryPassword.length < 8) {
      setError('Use at least 8 characters for your password.')
      return
    }
    if (recoveryPassword !== recoveryConfirmPassword) {
      setError('Your passwords do not match.')
      return
    }
    setSaving(true)
    try {
      const { error: passwordError } = await supabase.auth.updateUser({ password: recoveryPassword })
      if (passwordError) throw passwordError
      window.location.assign(authDestination())
    } catch (recoveryError) {
      setError(authErrorMessage(recoveryError))
    } finally {
      setSaving(false)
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
    setPasswordRecoveryStep('idle')
    setEmailSetupPending(false)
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
      <main className="mx-auto flex h-dvh min-h-0 w-full max-w-[560px] flex-col lg:grid lg:max-w-[1220px] lg:grid-cols-[minmax(0,1.1fr)_minmax(430px,.9fr)] lg:items-center lg:gap-7 lg:px-8 lg:py-8 xl:gap-12 xl:px-12">
        <div
          className="relative flex min-h-[270px] flex-1 touch-pan-y items-center justify-center overflow-hidden px-3 pb-5 pt-4 sm:min-h-[310px] lg:h-[min(82dvh,780px)] lg:min-h-0 lg:flex-none lg:rounded-[36px] lg:bg-[radial-gradient(ellipse_at_52%_48%,rgba(51,112,70,.42),rgba(13,40,26,.15)_62%)] lg:px-5 lg:pb-6 lg:pt-5"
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

        <section className="auth-scroll-panel mt-auto flex min-h-0 min-w-0 flex-col overflow-x-hidden overflow-y-auto overscroll-contain rounded-t-[30px] bg-[#fffdf9] px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-5 shadow-[0_-18px_55px_rgba(0,0,0,.18)] sm:rounded-t-[34px] sm:px-9 sm:pt-6 lg:mt-0 lg:max-h-[min(82dvh,780px)] lg:self-center lg:rounded-[32px] lg:px-8 lg:py-7 lg:shadow-[0_28px_80px_rgba(0,0,0,.24)]">
          <div className="auth-scroll-content mx-auto w-full max-w-[430px] lg:max-w-[480px]">
            <header className="mb-4 flex flex-wrap items-center justify-center gap-3 border-b border-[#e9ece5] pb-3.5">
              <a href="/" className="flex items-center gap-2 text-[#2c4934]" aria-label="Immy Drinks home">
                <img src="/immy-drinks-logo.png" alt="" className="size-9 object-contain" />
                <span className="font-heading text-base font-semibold tracking-tight">Immy Drinks</span>
              </a>

            </header>

            <h1 className="mb-4 font-heading text-xl font-semibold tracking-tight text-[#214b31]">
              {pendingPhone ? 'Verify your phone' : emailSetupPending ? 'Add recovery email' : passwordRecoveryStep === 'request' ? 'Reset your password' : passwordRecoveryStep === 'sent' ? 'Reset link sent' : passwordRecoveryStep === 'new-password' ? 'Choose a new password' : existingUser ? 'Finish your profile' : accountMode === 'signin' ? 'Welcome back!' : 'Create your account'}
            </h1>

            {!existingUser && !pendingPhone && !emailSetupPending && passwordRecoveryStep === 'idle' && (
              <div className="mb-3.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => signInWithProvider('google')}
                  className="flex h-12 w-full items-center justify-center gap-2.5 rounded-2xl border border-[#dbe6dc] bg-white text-sm font-semibold text-[#344b39] shadow-[0_4px_14px_rgba(25,78,42,.08)] transition hover:border-[#b8d0bd] hover:bg-[#fbfdfb] hover:shadow-[0_6px_18px_rgba(25,78,42,.12)] disabled:opacity-50"
                >
                  <span className="bg-[conic-gradient(from_-45deg,#4285f4_0deg_90deg,#34a853_90deg_180deg,#fbbc05_180deg_270deg,#ea4335_270deg_360deg)] bg-clip-text text-lg font-extrabold text-transparent">G</span>
                  Continue with Google
                </button>
                <div className="mt-3 flex items-center gap-3 text-[11px] text-[#9aa69e]">
                  <span className="h-px flex-1 bg-[#e9ece5]" />
                  <span>or</span>
                  <span className="h-px flex-1 bg-[#e9ece5]" />
                </div>
              </div>
            )}

            {!pendingPhone && !emailSetupPending && passwordRecoveryStep === 'idle' && (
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
                    {!existingEmail && (
                      <label className={labelClass}>
                        <span>Email{requiredMark}</span>
                        <input name="email" type="email" required autoComplete="email" placeholder="you@example.com" className={inputClass} />
                        <span className="text-[10px] font-normal text-[#98a49b]">We’ll use this email for password recovery.</span>
                      </label>
                    )}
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
                      <span>Email{requiredMark}</span>
                      <input name="email" type="email" required autoComplete="email" placeholder="you@example.com" className={inputClass} />
                      <span className="text-[10px] font-normal text-[#98a49b]">We’ll use this email for password recovery.</span>
                    </label>
                    <div className="grid gap-2 border-t border-[#e9ece5] pt-3">
                      <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-2.5">
                        <label className={labelClass + ' relative'}>
                          <span>Password{requiredMark}</span>
                          <input
                            name="password"
                            type={showPassword ? 'text' : 'password'}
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
                            className={inputClass + ' pr-12'}
                          />
                          <button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} className="absolute bottom-1.5 right-1.5 grid size-8 place-items-center rounded-lg text-[#71857a] transition hover:bg-[#eef4ed] hover:text-[#176b3a]">{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                        </label>
                        <label className={labelClass + ' relative'}>
                          <span>Confirm{requiredMark}</span>
                          <input
                            name="confirm_password"
                            type={showConfirmPassword ? 'text' : 'password'}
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
                            className={inputClass + ' pr-12'}
                          />
                          <button type="button" onClick={() => setShowConfirmPassword((visible) => !visible)} aria-label={showConfirmPassword ? 'Hide password' : 'Show password'} aria-pressed={showConfirmPassword} className="absolute bottom-1.5 right-1.5 grid size-8 place-items-center rounded-lg text-[#71857a] transition hover:bg-[#eef4ed] hover:text-[#176b3a]">{showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button>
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
                        <span>Email or phone number{requiredMark}</span>
                        <input name="identifier" type="text" required autoComplete="username" placeholder="you@example.com or 0770 000 000" className={inputClass} />
                      </label>
                      <label className={labelClass + ' relative'}>
                        <span>Password{requiredMark}</span>
                        <input name="password" type={showPassword ? 'text' : 'password'} required autoComplete="current-password" placeholder="Password" className={inputClass + ' pr-12'} />
                        <button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} className="absolute bottom-1.5 right-1.5 grid size-8 place-items-center rounded-lg text-[#71857a] transition hover:bg-[#eef4ed] hover:text-[#176b3a]">{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                      </label>
                    </div>
                    <div className="-mt-1 flex justify-end">
                      <button type="button" onClick={() => { void startPasswordRecovery() }} disabled={saving} className="min-h-10 px-2 text-xs font-semibold text-[#176b3a] underline-offset-2 hover:underline disabled:opacity-50">Forgot password?</button>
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

            {emailSetupPending && (
              <form onSubmit={(event) => {
                event.preventDefault()
                const email = String(new FormData(event.currentTarget).get('recovery_email') ?? '').trim().toLowerCase()
                setPendingEmail(email)
                setSaving(true)
                void attachRecoveryEmail(email).finally(() => setSaving(false))
              }} className={sectionCardClass + ' grid gap-3'}>
                <p className="text-xs leading-5 text-[#71857a]">Add an email address for password recovery. Email confirmation is skipped during signup.</p>
                <label className={labelClass}>
                  <span>Recovery email{requiredMark}</span>
                  <input name="recovery_email" type="email" required autoComplete="email" defaultValue={recoveryEmail || pendingEmail} placeholder="you@example.com" className={inputClass} />
                </label>
                {error && <p role="alert" className="rounded-xl bg-[#fff1ed] px-3.5 py-2.5 text-xs text-[#9b5140]">{error}</p>}
                {message && <p role="status" className="rounded-xl bg-[#edf5ed] px-3.5 py-2.5 text-xs leading-relaxed text-[#4f7758]">{message}</p>}
                <button type="submit" disabled={saving} className="inline-flex h-11 items-center justify-center rounded-full bg-[#176b3a] px-6 text-sm font-semibold text-white transition hover:bg-[#12542e] disabled:opacity-60">{saving ? 'Saving…' : 'Save recovery email'}</button>
              </form>
            )}

            {passwordRecoveryStep === 'request' && (
              <form onSubmit={requestPasswordRecovery} className={sectionCardClass + ' grid gap-3'}>
                <p className="text-xs leading-5 text-[#71857a]">Enter the email linked to your account and we’ll send a secure password reset link.</p>
                <label className={labelClass}>
                  <span>Email{requiredMark}</span>
                  <input type="email" required autoComplete="email" value={recoveryEmail} onChange={(event) => setRecoveryEmail(event.target.value)} placeholder="you@example.com" className={inputClass} />
                </label>
                {error && <p role="alert" className="rounded-xl bg-[#fff1ed] px-3.5 py-2.5 text-xs text-[#9b5140]">{error}</p>}
                <button type="submit" disabled={saving} className="inline-flex h-11 items-center justify-center rounded-full bg-[#176b3a] px-6 text-sm font-semibold text-white transition hover:bg-[#12542e] disabled:opacity-60">{saving ? 'Sending…' : 'Send reset link'}</button>
                <button type="button" onClick={() => { setPasswordRecoveryStep('idle'); setError(''); setMessage('') }} className="min-h-10 text-xs font-semibold text-[#176b3a] hover:underline">Back to sign in</button>
              </form>
            )}

            {passwordRecoveryStep === 'sent' && (
              <div className={sectionCardClass + ' grid gap-3'}>
                <p role="status" className="text-xs leading-5 text-[#71857a]">{message}</p>
                {error && <p role="alert" className="rounded-xl bg-[#fff1ed] px-3.5 py-2.5 text-xs text-[#9b5140]">{error}</p>}
                <button type="button" onClick={() => { setPasswordRecoveryStep('request'); setMessage(''); setError('') }} className="min-h-10 text-xs font-semibold text-[#176b3a] hover:underline">Try another email</button>
                <button type="button" onClick={() => { setPasswordRecoveryStep('idle'); setError(''); setMessage('') }} className="min-h-10 text-xs font-semibold text-[#176b3a] hover:underline">Back to sign in</button>
              </div>
            )}

            {passwordRecoveryStep === 'new-password' && (
              <form onSubmit={updateRecoveredPassword} className={sectionCardClass + ' grid gap-3'}>
                <p className="text-xs leading-5 text-[#71857a]">Choose a new password for your account.</p>
                <label className={labelClass + ' relative'}>
                  <span>New password{requiredMark}</span>
                  <input required minLength={8} autoComplete="new-password" type={showPassword ? 'text' : 'password'} value={recoveryPassword} onChange={(event) => setRecoveryPassword(event.target.value)} placeholder="8+ characters" className={inputClass + ' pr-12'} />
                  <button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} className="absolute bottom-1.5 right-1.5 grid size-8 place-items-center rounded-lg text-[#71857a] transition hover:bg-[#eef4ed] hover:text-[#176b3a]">{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                </label>
                <label className={labelClass + ' relative'}>
                  <span>Confirm new password{requiredMark}</span>
                  <input required minLength={8} autoComplete="new-password" type={showConfirmPassword ? 'text' : 'password'} value={recoveryConfirmPassword} onChange={(event) => setRecoveryConfirmPassword(event.target.value)} placeholder="Re-enter password" className={inputClass + ' pr-12'} />
                  <button type="button" onClick={() => setShowConfirmPassword((visible) => !visible)} aria-label={showConfirmPassword ? 'Hide password' : 'Show password'} aria-pressed={showConfirmPassword} className="absolute bottom-1.5 right-1.5 grid size-8 place-items-center rounded-lg text-[#71857a] transition hover:bg-[#eef4ed] hover:text-[#176b3a]">{showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                </label>
                {error && <p role="alert" className="rounded-xl bg-[#fff1ed] px-3.5 py-2.5 text-xs text-[#9b5140]">{error}</p>}
                <button type="submit" disabled={saving} className="inline-flex h-11 items-center justify-center rounded-full bg-[#176b3a] px-6 text-sm font-semibold text-white transition hover:bg-[#12542e] disabled:opacity-60">{saving ? 'Updating…' : 'Update password'}</button>
              </form>
            )}

            {!existingUser && !pendingPhone && !emailSetupPending && passwordRecoveryStep === 'idle' && (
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
