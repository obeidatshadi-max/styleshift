'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import { useRouter, useSearchParams } from 'next/navigation'
import { useT, useStyleData } from '@/lib/i18n'
import LangToggle from '@/components/LangToggle'
import ThemeToggle from '@/components/ThemeToggle'
import ForgotPasswordForm from './ForgotPasswordForm'
import PasswordInput from './PasswordInput'

const STYLE_COLOR: Record<string, string> = { driver:'var(--purple)', expressive:'var(--green)', amiable:'var(--pink)', analytical:'var(--cyan)' }

export default function LoginForm() {
  const supabase = createClient()
  const router = useRouter()
  const searchParams = useSearchParams()
  const t = useT()
  const { STYLES, STYLE_ORDER } = useStyleData()

  // The home page links straight to the right form: /login?tab=manager&mode=signup and so on.
  const startTab = searchParams.get('tab') === 'manager' ? 'manager' : 'rep'
  const startRepMode = searchParams.get('rep') === 'individual' ? 'individual' : 'mobile'
  const [tab, setTab] = useState<'rep' | 'manager'>(startTab)
  const [repMode, setRepMode] = useState<'mobile' | 'individual'>(startRepMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>(
    searchParams.get('mode') === 'signup' && (startTab === 'manager' || startRepMode === 'individual') ? 'signup' : 'login')
  const [mobile, setMobile] = useState('')
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [howOpen, setHowOpen] = useState(false)

  // Every place the visible form changes shape (rep/manager tab, mobile/individual
  // sub-tab, login/signup toggle) must drop whatever error or in-flight loading
  // state belonged to the form the user just left — otherwise a stale "sign-in
  // failed" or a stuck spinner from one context bleeds into an unrelated one.
  function resetTransientState() {
    setError(null)
    setLoading(false)
    setMode('login')
    setPin('')
  }

  useEffect(() => {
    const failure = searchParams.get('confirm_error')
    if (failure) setError(t(failure === 'reset' ? 'login.resetLinkError' : 'login.confirmError'))
  }, [searchParams, t])

  // Supabase delivers an expired/invalid magic-link as a URL hash fragment
  // (#error=access_denied&error_code=otp_expired&...), not a query param —
  // read it once on mount and surface the same friendly message.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.location.hash) return
    const hashParams = new URLSearchParams(window.location.hash.slice(1))
    if (hashParams.get('error')) {
      setError(t('login.confirmError'))
      // Plain History API, not router.replace — this component sits inside
      // a Suspense boundary (useSearchParams requires it), and a router
      // navigation re-suspends it, remounting LoginForm and wiping the
      // error state we just set above.
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [t])

  // Mobile + PIN sign-in. The server route signs in with the PIN as the
  // account's Supabase password and writes the session cookie directly — no
  // token ever passes through client state.
  async function handleRepLogin(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const res = await fetch('/api/rep-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobile, pin }),
    })
    const data = await res.json()
    if (!res.ok) {
      setError(data.error)
      setLoading(false)
      return
    }

    const redirect = searchParams.get('redirect') || '/play'
    router.push(redirect)
    router.refresh()
  }

  async function handleRepIndividualAuth(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    if (mode === 'signup') {
      // Same server-side pattern as manager signup: creates an already-confirmed
      // account (no email sent), then signs straight in. Unlike /api/rep-join,
      // there's no invite code — this is a solo account with no company_id,
      // not attached to any manager's team.
      const res = await fetch('/api/rep-signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error); setLoading(false); return }
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) { setError(error.message); setLoading(false); return }
      const redirect = searchParams.get('redirect') || '/play'
      router.push(redirect)
      router.refresh()
      return
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) { setError(error.message); setLoading(false); return }
    const redirect = searchParams.get('redirect') || '/play'
    router.push(redirect)
    router.refresh()
  }

  async function handleManagerLogin(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    if (mode === 'signup') {
      // Create the account server-side (already-confirmed, no email sent), then
      // sign straight in. Avoids Supabase's built-in email rate limit entirely.
      const res = await fetch('/api/manager-signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error); setLoading(false); return }
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) { setError(error.message); setLoading(false); return }
      const redirect = searchParams.get('redirect') || '/play'
      router.push(redirect)
      router.refresh()
      return
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) { setError(error.message); setLoading(false); return }
    // A manager signing in wants their team, not the practice game. If the
    // account is not a manager after all, the proxy sends /dashboard on to /play.
    const redirect = searchParams.get('redirect') || '/dashboard'
    router.push(redirect)
    router.refresh()
  }

  const inputStyle: React.CSSProperties = {
    background: 'var(--surface-subtle)', border: '1px solid var(--line)', borderRadius: 10,
    padding: '12px 14px', color: 'var(--ink)', fontFamily: 'var(--sans)', fontSize: 16,
    outline: 'none', width: '100%',
  }
  const btnPrimary: React.CSSProperties = {
    background: 'var(--cyan)', color: 'var(--on-accent)', border: '1px solid var(--cyan)',
    borderRadius: 10, padding: '12px 18px', fontFamily: 'var(--mono)', fontSize: 14,
    letterSpacing: 'normal', textTransform: 'none', cursor: 'pointer',
    boxShadow: 'var(--glow-cyan)', touchAction: 'manipulation', width: '100%',
  }

  return (
    <div className="field-ui login-screen" style={{ position: 'relative', zIndex: 1, maxWidth: 440, margin: '0 auto', padding: '40px 20px 80px' }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 20 }}>
        <ThemeToggle /><LangToggle />
      </div>
      <div style={{ textAlign: 'center', marginBottom: 24 }}>
        <div style={{ fontFamily: 'var(--mono)', fontSize: 14, letterSpacing: 'normal', color: 'var(--cyan)', textTransform: 'none', marginBottom: 12 }}>{t('eyebrow')}</div>
        <h1 style={{ fontSize: 'clamp(28px,6vw,40px)', fontWeight: 800, letterSpacing: 'normal' }}>
          STYLE<span style={{ color: 'var(--cyan)' }}>SHIFT</span>
        </h1>
        <p style={{ color: 'var(--ink-dim)', fontSize: 16, marginTop: 8, letterSpacing: 'normal', textTransform: 'none' }}>{t('tagline')}</p>
      </div>

      {/* Tab switcher */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 14, background: 'var(--surface-subtle)', borderRadius: 10, padding: 4 }}>
        {(['rep', 'manager'] as const).map(t2 => (
          <button
            key={t2}
            onClick={() => { setTab(t2); resetTransientState() }}
            style={{
              flex: 1, padding: '9px 0', border: 'none', borderRadius: 8,
              fontFamily: 'var(--mono)', fontSize: 14, letterSpacing: 'normal', textTransform: 'none',
              cursor: 'pointer', transition: 'all .15s',
              background: tab === t2 ? 'var(--cyan)' : 'transparent',
              color: tab === t2 ? 'var(--on-accent)' : 'var(--ink-dim)',
              fontWeight: tab === t2 ? 700 : 400,
            }}
          >
            {t2 === 'rep' ? t('login.repTab') : t('login.managerTab')}
          </button>
        ))}
      </div>

      <div style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 16, padding: 24, boxShadow: 'var(--shadow)' }}>
        {tab === 'rep' ? (
          <>
            <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
              {(['mobile', 'individual'] as const).map(m => (
                <button
                  key={m}
                  type="button"
                  onClick={() => { setRepMode(m); resetTransientState() }}
                  style={{
                    background: 'transparent', border: 'none', padding: 0, cursor: 'pointer',
                    fontFamily: 'var(--mono)', fontSize: 14, letterSpacing: 'normal', textTransform: 'none',
                    color: repMode === m ? 'var(--cyan)' : 'var(--ink-dim)',
                    borderBottom: repMode === m ? '2px solid var(--cyan)' : '2px solid transparent',
                    paddingBottom: 4,
                  }}
                >
                  {m === 'mobile' ? t('login.repModeMobile') : t('login.repModeIndividual')}
                </button>
              ))}
            </div>
            {repMode === 'mobile' ? (
              <form onSubmit={handleRepLogin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ fontFamily: 'var(--mono)', fontSize: 14, letterSpacing: 'normal', textTransform: 'none', color: 'var(--ink-dim)' }}>
                  {t('login.mobileLabel')}
                </div>
                <input
                  type="tel"
                  value={mobile}
                  onChange={e => setMobile(e.target.value)}
                  placeholder={t('join.mobilePlaceholder')}
                  required
                  style={inputStyle}
                />
                <div style={{ fontFamily: 'var(--mono)', fontSize: 14, letterSpacing: 'normal', textTransform: 'none', color: 'var(--ink-dim)' }}>
                  {t('login.pinLabel')}
                </div>
                <PasswordInput
                  inputMode="numeric"
                  autoComplete="current-password"
                  maxLength={6}
                  value={pin}
                  onChange={setPin}
                  placeholder={t('login.pinPlaceholder')}
                  ariaLabel={t('login.pinLabel')}
                  required
                  style={inputStyle}
                />
                {error && (
                  <p style={{ color: 'var(--red)', fontSize: 16, fontFamily: 'var(--mono)' }}>{error}</p>
                )}
                <button type="submit" disabled={loading} style={btnPrimary}>
                  {loading ? t('login.signingIn') : t('login.mobileSignIn')}
                </button>
                <p style={{ color: 'var(--ink-dim)', fontSize: 14, lineHeight: 1.5, margin: 0 }}>
                  {t('login.mobileHint')}
                </p>
                <p style={{ color: 'var(--ink-dim)', fontSize: 14, lineHeight: 1.5, margin: 0 }}>
                  {t('login.forgotPin')}
                </p>
              </form>
            ) : mode === 'forgot' ? (
              <ForgotPasswordForm initialEmail={email} onBack={() => { setMode('login'); setError(null) }} />
            ) : (
              <form onSubmit={handleRepIndividualAuth} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder={t('login.email')} aria-label={t('login.email')} required style={inputStyle} />
                <PasswordInput autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={setPassword} placeholder={t('login.password')} ariaLabel={t('login.password')} required style={inputStyle} />
                {mode === 'login' && (
                  <button type="button" onClick={() => { setMode('forgot'); setError(null) }}
                    style={{ background: 'transparent', border: 'none', color: 'var(--cyan)', fontSize: 15, cursor: 'pointer', fontFamily: 'var(--sans)', textAlign: 'start', padding: 0 }}>
                    {t('login.forgot')}
                  </button>
                )}
                {error && <p style={{ color: 'var(--red)', fontSize: 16, fontFamily: 'var(--mono)' }}>{error}</p>}
                <button type="submit" disabled={loading} style={btnPrimary}>
                  {loading ? t('login.signingIn') : mode === 'login' ? t('login.signIn') : t('login.createAccount')}
                </button>
                <button type="button" onClick={() => { setMode(m => m === 'login' ? 'signup' : 'login'); setError(null) }}
                  style={{ background: 'transparent', border: 'none', color: 'var(--ink-dim)', fontSize: 16, cursor: 'pointer', fontFamily: 'var(--sans)' }}>
                  {mode === 'login' ? t('login.toSignup') : t('login.toLogin')}
                </button>
                <p style={{ color: 'var(--ink-dim)', fontSize: 14, lineHeight: 1.5, margin: 0 }}>
                  {t('login.repIndividualHint')}
                </p>
              </form>
            )}
          </>
        ) : mode === 'forgot' ? (
          <ForgotPasswordForm initialEmail={email} onBack={() => { setMode('login'); setError(null) }} />
        ) : (
          <form onSubmit={handleManagerLogin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder={t('login.email')} aria-label={t('login.email')} required style={inputStyle} />
            <PasswordInput autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={setPassword} placeholder={t('login.password')} ariaLabel={t('login.password')} required style={inputStyle} />
            {mode === 'login' && (
              <button type="button" onClick={() => { setMode('forgot'); setError(null) }}
                style={{ background: 'transparent', border: 'none', color: 'var(--cyan)', fontSize: 15, cursor: 'pointer', fontFamily: 'var(--sans)', textAlign: 'start', padding: 0 }}>
                {t('login.forgot')}
              </button>
            )}
            {error && <p style={{ color: error === t('login.checkEmail') ? 'var(--green)' : 'var(--red)', fontSize: 16, fontFamily: 'var(--mono)' }}>{error}</p>}
            <button type="submit" disabled={loading} style={btnPrimary}>
              {loading ? t('login.signingIn') : mode === 'login' ? t('login.signIn') : t('login.createAccount')}
            </button>
            <button type="button" onClick={() => { setMode(m => m === 'login' ? 'signup' : 'login'); setError(null) }}
              style={{ background: 'transparent', border: 'none', color: 'var(--ink-dim)', fontSize: 16, cursor: 'pointer', fontFamily: 'var(--sans)' }}>
              {mode === 'login' ? t('login.toSignup') : t('login.toLogin')}
            </button>
          </form>
        )}
      </div>

      {/* Product explanation — collapsed by default so a returning user lands
          straight on the login form; still one tap away for a first-time visitor. */}
      <div style={{ marginTop: 20 }}>
        <button
          type="button"
          onClick={() => setHowOpen(o => !o)}
          aria-expanded={howOpen}
          style={{
            width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
            background: 'var(--surface-subtle)', border: '1px solid var(--line)', borderRadius: 10,
            padding: '12px 16px', cursor: 'pointer',
            fontFamily: 'var(--mono)', fontSize: 14, letterSpacing: 'normal', textTransform: 'none', color: 'var(--ink-dim)',
          }}
        >
          <span>{t('how.reopen')}</span>
          <span style={{ display: 'inline-block', transition: 'transform .15s', transform: howOpen ? 'rotate(180deg)' : 'none' }}>▾</span>
        </button>

        {howOpen && (
          <div style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderTop: 'none', borderRadius: '0 0 16px 16px', padding: 20, boxShadow: 'var(--shadow)' }}>
            <h2 style={{ fontSize: 18, fontWeight: 800, letterSpacing: 'normal', marginBottom: 8, lineHeight: 1.25 }}>{t('login.hookHeadline')}</h2>
            <p style={{ color: 'var(--ink-dim)', fontSize: 16, lineHeight: 1.55, marginBottom: 16 }}>{t('login.hookBody')}</p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
              {([
                { label: t('login.hookSpsLabel'), body: t('sps.intro') },
                { label: t('nav.tabTrain'), body: t('login.hookTrain') },
                { label: t('nav.tabRehearse'), body: t('login.hookRehearse') },
                { label: t('nav.tabPerform'), body: t('login.hookPerform') },
              ]).map(step => (
                <div key={step.label} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <span style={{ flexShrink: 0, fontFamily: 'var(--mono)', fontSize: 14, letterSpacing: 'normal', textTransform: 'none', color: 'var(--cyan)', border: '1px solid var(--cyan)', borderRadius: 20, padding: '4px 10px', marginTop: 1 }}>{step.label}</span>
                  <span style={{ fontSize: 14, color: 'var(--ink-dim)', lineHeight: 1.5 }}>{step.body}</span>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {STYLE_ORDER.map(k => {
                const s = STYLES[k]; const c = STYLE_COLOR[k]
                return (
                  <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontFamily: 'var(--mono)', fontSize: 14, letterSpacing: 'normal', border: `1px solid ${c}`, color: c, borderRadius: 20, padding: '5px 10px', background: 'var(--surface-subtle)' }}>
                    {s.icon} {s.name}
                  </span>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
