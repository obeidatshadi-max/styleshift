'use client'
import { useEffect, useState } from 'react'
import { useRouter, useParams } from 'next/navigation'
import { useT, useLang } from '@/lib/i18n'
import { logInviteEvent } from '@/lib/invite-events'
import LangToggle from '@/components/LangToggle'
import { createClient } from '@/lib/supabase-browser'
import { joinTeam } from '@/lib/join-team'

export default function InvitePage() {
  const router = useRouter()
  const params = useParams()
  const code = params.code as string
  const t = useT()
  const { dir } = useLang()

  const [name, setName] = useState('')
  const [mobile, setMobile] = useState('')
  const [pin, setPin] = useState('')
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle')
  const [message, setMessage] = useState('')

  // A rep who already signed up alone and is signed in: join with that account (keeps XP and
  // history) instead of making a second mobile + PIN account.
  const [soloSignedIn, setSoloSignedIn] = useState(false)
  const [soloError, setSoloError] = useState('')
  useEffect(() => {
    let live = true
    void (async () => {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: profile } = await supabase.from('profiles').select('company_id, role').eq('id', user.id).maybeSingle()
      if (live && profile && profile.role === 'rep' && !profile.company_id) setSoloSignedIn(true)
    })()
    return () => { live = false }
  }, [])

  async function joinWithAccount() {
    setStatus('loading'); setMessage(''); setSoloError('')
    const r = await joinTeam(code)
    if (!r.ok) { setStatus('idle'); setSoloError(t(r.error)); return }
    setStatus('done')
    setMessage(t('join.welcome', { name: r.companyName }))
    setTimeout(() => { router.push('/play'); router.refresh() }, 1400)
  }

  // Top of the invite funnel: an anonymous visitor landing on their manager's
  // link, before any account exists. Fired once per page load, not per retry.
  useEffect(() => { logInviteEvent('link_opened', code) }, [code])

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault()
    setStatus('loading')
    setMessage('')

    const res = await fetch('/api/rep-join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mobile, pin, inviteCode: code }),
    })
    const data = await res.json()
    if (!res.ok) {
      setStatus('error')
      setMessage(data.error)
      return
    }

    // Session cookie is already set by the server — nothing left to do here.
    setStatus('done')
    setMessage(t('join.welcome', { name: data.company_name }))
    setTimeout(() => {
      router.push('/play')
      router.refresh()
    }, 1400)
  }

  const inputStyle: React.CSSProperties = {
    background: 'rgba(0,0,0,.3)', border: '1px solid var(--line)', borderRadius: 10,
    padding: '12px 14px', color: 'var(--ink)', fontFamily: 'var(--sans)', fontSize: 14,
    outline: 'none', width: '100%',
  }
  const btnStyle: React.CSSProperties = {
    background: 'var(--cyan)', color: 'var(--on-accent)', border: '1px solid var(--cyan)',
    borderRadius: 10, padding: '12px 18px', fontFamily: 'var(--mono)', fontSize: 12,
    letterSpacing: '.15em', textTransform: 'uppercase', cursor: 'pointer',
    boxShadow: 'var(--glow-cyan)', touchAction: 'manipulation', width: '100%',
  }

  return (
    <div dir={dir} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', flexDirection: 'column', gap: 16, padding: 20, position: 'relative', zIndex: 1 }}>
      <div style={{ alignSelf: 'flex-end', position: 'absolute', top: 20, right: 20 }}>
        <LangToggle />
      </div>

      <div style={{ fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.45em', color: 'var(--cyan)', textTransform: 'uppercase' }}>
        {t('join.eyebrow')}
      </div>
      <h1 style={{ fontSize: 'clamp(22px,5vw,36px)', fontWeight: 800 }}>
        STYLE<span style={{ color: 'var(--cyan)' }}>SHIFT</span>
      </h1>

      {status === 'done' ? (
        <div style={{ textAlign: 'center' }}>
          <div style={{ color: 'var(--green)', fontFamily: 'var(--mono)', fontSize: 15, fontWeight: 700 }}>{message}</div>
          <div style={{ color: 'var(--ink-dim)', fontSize: 13, marginTop: 8 }}>{t('join.redirecting')}</div>
        </div>
      ) : (
        <div style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 16, padding: 24, boxShadow: 'var(--shadow)', width: '100%', maxWidth: 380 }}>
          <div style={{ fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.2em', textTransform: 'uppercase', color: 'var(--ink-dim)', marginBottom: 16 }}>
            {t('join.subtitle')}
          </div>
          {soloSignedIn && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18, paddingBottom: 18, borderBottom: '1px solid var(--line)' }}>
              <p style={{ color: 'var(--ink)', fontSize: 14, lineHeight: 1.5, margin: 0 }}>{t('joinTeam.inviteSignedIn')}</p>
              {soloError && <p role="alert" style={{ color: 'var(--red)', fontSize: 13, margin: 0 }}>{soloError}</p>}
              <button type="button" onClick={() => void joinWithAccount()} disabled={status === 'loading'} style={btnStyle}>
                {status === 'loading' ? t('join.loading') : t('joinTeam.inviteUseAccount')}
              </button>
            </div>
          )}
          <form onSubmit={handleJoin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder={t('join.yourName')}
              aria-label={t('join.yourName')}
              required
              style={inputStyle}
            />
            <input
              type="tel"
              value={mobile}
              onChange={e => setMobile(e.target.value)}
              placeholder={t('join.mobilePlaceholder')}
              aria-label={t('join.mobilePlaceholder')}
              required
              style={inputStyle}
            />
            <input
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={6}
              value={pin}
              onChange={e => setPin(e.target.value)}
              placeholder={t('join.pinPlaceholder')}
              aria-label={t('join.pinPlaceholder')}
              required
              style={inputStyle}
            />
            <p style={{ color: 'var(--ink-dim)', fontSize: 11.5, lineHeight: 1.5, margin: 0 }}>
              {t('join.pinHint')}
            </p>
            {status === 'error' && (
              <p style={{ color: 'var(--red)', fontSize: 13, fontFamily: 'var(--mono)' }}>{message}</p>
            )}
            <button type="submit" disabled={status === 'loading'} style={btnStyle}>
              {status === 'loading' ? t('join.loading') : t('join.submit')}
            </button>
          </form>
          <p style={{ color: 'var(--ink-dim)', fontSize: 12, marginTop: 12, lineHeight: 1.6 }}>
            {t('join.hint')}
          </p>
          <a href="/login" style={{ display: 'block', textAlign: 'center', color: 'var(--cyan)', fontSize: 12.5, marginTop: 14, textDecoration: 'none' }}>
            {t('join.alreadyHaveAccount')}
          </a>
        </div>
      )}
    </div>
  )
}
