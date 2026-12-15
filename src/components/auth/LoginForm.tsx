'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import { useRouter, useSearchParams } from 'next/navigation'
import { useT, useStyleData } from '@/lib/i18n'
import LangToggle from '@/components/LangToggle'
import ThemeToggle from '@/components/ThemeToggle'
import ForgotPasswordForm from './ForgotPasswordForm'
import PasswordInput from './PasswordInput'
import { authErrorKey, postAuth, supabaseErrorCode } from '@/lib/auth-errors'
import { parseInviteCode } from '@/lib/invite-code'
import { safeRedirect } from '@/lib/safe-redirect'

const STYLE_COLOR: Record<string, string> = { driver:'var(--purple)', expressive:'var(--green)', amiable:'var(--pink)', analytical:'var(--cyan)' }

type SignupKind = 'invite' | 'solo' | 'manager'

export default function LoginForm() {
  const supabase = createClient()
  const router = useRouter()
  const searchParams = useSearchParams()
  const t = useT()
  const { STYLES, STYLE_ORDER } = useStyleData()

  // The home page links straight to the right form: /login?tab=manager&mode=signup and so on.
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>(
    ['signup', 'invite'].includes(searchParams.get('mode') ?? '') ? 'signup' : 'login')
  // Who is signing up. Null shows the three choices first.
  const [who, setWho] = useState<SignupKind | null>(
    searchParams.get('mode') === 'invite' ? 'invite'
      : searchParams.get('tab') === 'manager' ? 'manager'
      : searchParams.get('rep') === 'individual' ? 'solo' : null)
  // One box for everyone: a mobile number (rep from a team, PIN) or an email (password).
  const [login, setLogin] = useState('')
  const [secret, setSecret] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [inviteText, setInviteText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [howOpen, setHowOpen] = useState(false)

  const isEmail = login.includes('@')
  const looksLikeMobile = !isEmail && /[\d\u0660-\u0669\u06F0-\u06F9]/.test(login)
  const redirect = safeRedirect(searchParams.get('redirect'))

  // Changing form drops the error and spinner that belonged to the one the person just left.
  function show(next: 'login' | 'signup' | 'forgot', kind: SignupKind | null = null) {
    setMode(next); setWho(kind); setError(null); setLoading(false)
  }
  function fail(code: unknown) { setError(t(authErrorKey(code))); setLoading(false) }
  // No router.refresh(): the page after sign-in is always fetched fresh, so it only loaded it twice.
  function go(path: string) { router.push(path) }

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

  // Returns the error code, or null when the person is signed in.
  async function emailSignIn(address: string, pass: string): Promise<string | null> {
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: address, password: pass })
      return error ? supabaseErrorCode(error) : null
    } catch { return 'network' }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!isEmail && !looksLikeMobile) { fail('badLogin'); return }
    setLoading(true)
    if (isEmail) {
      const code = await emailSignIn(login.trim(), secret)
      if (code) { fail(code); return }
      // Managers want their team. The proxy sends anyone who is not a manager on to /play.
      go(redirect ?? '/dashboard')
      return
    }
    // The server signs in with the PIN and writes the session cookie itself: no token ever
    // passes through client state.
    const r = await postAuth('/api/rep-login', { mobile: login, pin: secret })
    if (!r.ok) { fail(r.code); return }
    go(redirect ?? '/play')
  }

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (who === 'invite') {
      const code = parseInviteCode(inviteText)
      if (!code) { setError(t('joinTeam.err.format')); return }
      setLoading(true)
      router.push(`/invite/${code}`)
      return
    }
    if (password.length < 6) { fail('shortPassword'); return }
    setLoading(true)
    const address = email.trim()
    // The account is created ready to use (no confirmation email), then signed straight in.
    const r = who === 'manager'
      ? await postAuth('/api/manager-signup', { email: address, password })
      : await postAuth('/api/rep-signup', { email: address, password, name })
    const taken = !r.ok && r.code === 'emailTaken'
    if (!r.ok && !taken) { fail(r.code); return }
    const code = await emailSignIn(address, password)
    // Already registered: the right password simply signs them in; otherwise say the email is taken.
    if (code) { fail(taken && code === 'badCreds' ? 'emailTaken' : code); return }
    if (taken) { go(redirect ?? '/dashboard'); return }
    // A new manager has no team yet, so the next step is naming it, not the practice game.
    go(who === 'manager' ? '/onboarding' : redirect ?? '/play')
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

  const btnSecondary: React.CSSProperties = {
    background: 'transparent', color: 'var(--ink)', border: '1px solid var(--line)', borderRadius: 10, padding: '12px 18px',
    fontFamily: 'var(--sans)', fontSize: 16, cursor: 'pointer', touchAction: 'manipulation', width: '100%',
  }
  const linkStyle: React.CSSProperties = {
    background: 'transparent', border: 'none', color: 'var(--cyan)', fontSize: 15, cursor: 'pointer',
    fontFamily: 'var(--sans)', textAlign: 'start', padding: '6px 0', touchAction: 'manipulation',
  }
  const formStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 14 }
  const labelStyle: React.CSSProperties = { fontSize: 15, color: 'var(--ink-dim)' }
  const hintStyle: React.CSSProperties = { color: 'var(--ink-dim)', fontSize: 14, lineHeight: 1.5, margin: 0 }
  const errorLine = error && <p role="alert" style={{ color: 'var(--red)', fontSize: 16, lineHeight: 1.5, margin: 0 }}>{error}</p>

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

      <div style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 16, padding: 24, boxShadow: 'var(--shadow)' }}>
        {mode === 'forgot' ? (
          <ForgotPasswordForm initialEmail={isEmail ? login : ''} onBack={() => show('login')} />
        ) : mode === 'login' ? (
          <form onSubmit={handleLogin} style={formStyle}>
            <label htmlFor="login-id" style={labelStyle}>{t('login.idLabel')}</label>
            <input id="login-id" type="text" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              dir="ltr" value={login} onChange={e => setLogin(e.target.value)} placeholder="07901234567" required
              style={{ ...inputStyle, textAlign: 'start' }} />
            <div style={labelStyle}>{looksLikeMobile ? t('login.pinLabel') : isEmail ? t('login.password') : t('login.secretLabel')}</div>
            <PasswordInput autoComplete="current-password" inputMode={looksLikeMobile ? 'numeric' : undefined} maxLength={looksLikeMobile ? 6 : undefined} value={secret} onChange={setSecret}
              ariaLabel={looksLikeMobile ? t('login.pinLabel') : isEmail ? t('login.password') : t('login.secretLabel')} required style={inputStyle} />
            {errorLine}
            <button type="submit" disabled={loading} style={btnPrimary}>{loading ? t('login.signingIn') : t('login.signIn')}</button>
            {/* A PIN has no email to send a link to: only the manager can reset it. */}
            {looksLikeMobile
              ? <p style={hintStyle}>{t('login.forgotPin')}</p>
              : <button type="button" onClick={() => show('forgot')} style={linkStyle}>{t('login.forgot')}</button>}
            <button type="button" onClick={() => show('signup')} style={btnSecondary}>{t('login.newHere')}</button>
          </form>
        ) : who === null ? (
          <div style={formStyle}>
            <h2 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>{t('login.whoTitle')}</h2>
            {(['invite', 'solo', 'manager'] as const).map(k => (
              <button key={k} type="button" onClick={() => show('signup', k)} style={{ ...btnSecondary, textAlign: 'start', padding: '14px 16px' }}>
                <strong style={{ display: 'block', fontSize: 16 }}>{t(`login.who.${k}`)}</strong>
                <span style={{ display: 'block', color: 'var(--ink-dim)', fontSize: 14, marginTop: 4 }}>{t(`login.who.${k}Sub`)}</span>
              </button>
            ))}
            <button type="button" onClick={() => show('login')} style={linkStyle}>{t('login.toLogin')}</button>
          </div>
        ) : (
          <form onSubmit={handleSignup} style={formStyle}>
            <h2 style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>{t(`login.who.${who}`)}</h2>
            {who === 'invite' ? (
              <>
                <p style={hintStyle}>{t('login.inviteHint')}</p>
                <input type="text" dir="ltr" value={inviteText} onChange={e => setInviteText(e.target.value)} maxLength={300}
                  placeholder={t('joinTeam.placeholder')} aria-label={t('joinTeam.label')} required style={inputStyle} />
              </>
            ) : (
              <>
                {who === 'solo' && <input type="text" autoComplete="name" value={name} onChange={e => setName(e.target.value)} maxLength={80}
                  placeholder={t('login.nameOptional')} aria-label={t('login.nameOptional')} style={inputStyle} />}
                <input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder={t('login.email')} aria-label={t('login.email')} required style={inputStyle} />
                <PasswordInput autoComplete="new-password" value={password} onChange={setPassword} placeholder={t('login.newPassword')} ariaLabel={t('login.password')} required style={inputStyle} />
              </>
            )}
            {errorLine}
            <button type="submit" disabled={loading} style={btnPrimary}>
              {loading ? t('login.signingIn') : who === 'invite' ? t('login.openInvite') : t('login.createAccount')}
            </button>
            <button type="button" onClick={() => show('signup')} style={linkStyle}>{t('login.otherWays')}</button>
            <button type="button" onClick={() => show('login')} style={linkStyle}>{t('login.toLogin')}</button>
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
