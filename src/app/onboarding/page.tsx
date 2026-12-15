'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useT } from '@/lib/i18n'
import LangToggle from '@/components/LangToggle'

export default function OnboardingPage() {
  const router = useRouter()
  const t = useT()
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [inviteLink, setInviteLink] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [regenerating, setRegenerating] = useState(false)
  const [regenerated, setRegenerated] = useState(false)
  const [regenerateError, setRegenerateError] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    // A thrown network/offline error here (not just a non-2xx response) must
    // still land the manager back in a usable, retryable state — before this
    // caught it, a dropped connection left "Creating..." stuck forever.
    const res = await fetch('/api/onboarding', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ companyName: name }),
    }).catch(() => null)
    if (!res) { setError(t('authErr.network')); setLoading(false); return }
    const data = await res.json().catch(() => null)
    if (!res.ok || !data) { setError(t(res.status === 403 ? 'joinTeam.err.already' : 'authErr.generic')); setLoading(false); return }
    const origin = window.location.origin
    setInviteLink(`${origin}/invite/${data.company.invite_code}`)
    setLoading(false)
  }

  function copyLink() {
    if (!inviteLink) return
    navigator.clipboard.writeText(inviteLink)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  async function regenerateLink() {
    setRegenerating(true)
    setRegenerateError(false)
    const res = await fetch('/api/onboarding/regenerate-invite', { method: 'POST' }).catch(() => null)
    setRegenerating(false)
    if (!res?.ok) { setRegenerateError(true); return }
    const data = await res.json()
    setInviteLink(`${window.location.origin}/invite/${data.company.invite_code}`)
    setRegenerated(true)
    setTimeout(() => setRegenerated(false), 2000)
  }

  const inputStyle: React.CSSProperties = {
    background: 'var(--surface-subtle)', border: '1px solid var(--line)', borderRadius: 10,
    padding: '12px 14px', color: 'var(--ink)', fontFamily: 'var(--sans)', fontSize: 16,
    outline: 'none', width: '100%',
  }
  const btnPrimary: React.CSSProperties = {
    background: 'var(--cyan)', color: 'var(--on-accent)', border: '1px solid var(--cyan)',
    borderRadius: 10, padding: '12px 18px', fontFamily: 'var(--sans)', fontSize: 16, fontWeight: 700,
    cursor: 'pointer',
    boxShadow: 'var(--glow-cyan)', touchAction: 'manipulation', width: '100%',
  }
  const btnGhost: React.CSSProperties = {
    background: 'transparent', color: 'var(--cyan)', border: '1px solid var(--cyan)',
    borderRadius: 10, padding: '12px 18px', fontFamily: 'var(--sans)', fontSize: 16, fontWeight: 700,
    cursor: 'pointer',
    touchAction: 'manipulation', flex: 1,
  }

  return (
    <div style={{ position: 'relative', zIndex: 1, maxWidth: 480, margin: '0 auto', padding: '40px 20px 80px' }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 20 }}><LangToggle /></div>
      <div style={{ textAlign: 'center', marginBottom: 32 }}>
        <div style={{ fontFamily: 'var(--mono)', fontSize: 14, color: 'var(--cyan)', textTransform: 'uppercase', marginBottom: 12 }}>{t('onb.eyebrow')}</div>
        <h1 style={{ fontSize: 'clamp(24px,5vw,36px)', fontWeight: 800 }}>
          STYLE<span style={{ color: 'var(--cyan)' }}>SHIFT</span>
        </h1>
        <p style={{ color: 'var(--ink-dim)', fontSize: 14, marginTop: 8 }}>{t('onb.title')}</p>
      </div>

      <div style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 16, padding: 24, boxShadow: 'var(--shadow)' }}>
        {!inviteLink ? (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <label htmlFor="company-name" style={{ fontFamily: 'var(--mono)', fontSize: 14, color: 'var(--ink-dim)' }}>{t('onb.name')}</label>
            <input
              id="company-name"
              value={name} onChange={e => setName(e.target.value)}
              placeholder={t('onb.namePlaceholder')} required
              style={inputStyle}
            />
            {error && <p style={{ color: 'var(--red)', fontSize: 14, fontFamily: 'var(--mono)' }}>{error}</p>}
            <button type="submit" disabled={loading} style={btnPrimary}>
              {loading ? '...' : t('onb.create')}
            </button>
          </form>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ color: 'var(--green)', fontFamily: 'var(--mono)', fontSize: 14, letterSpacing: '.1em' }}>{t('onb.created')}</div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontFamily: 'var(--mono)', fontSize: 14, color: 'var(--ink-dim)' }}>{t('onb.link')}</span>
                <button onClick={regenerateLink} disabled={regenerating}
                  style={{ background: 'none', border: 'none', color: 'var(--ink-dim)', fontFamily: 'var(--mono)', fontSize: 14, cursor: regenerating ? 'default' : 'pointer', textDecoration: 'underline' }}>
                  {regenerating ? '…' : regenerated ? t('onb.newLinkDone') : t('onb.newLink')}
                </button>
              </div>
              <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--line)', borderRadius: 10, padding: '12px 14px', fontFamily: 'var(--mono)', fontSize: 14, color: 'var(--cyan)', wordBreak: 'break-all', lineHeight: 1.5, direction: 'ltr' }}>{inviteLink}</div>
              {regenerateError && <p style={{ color: 'var(--red)', fontSize: 14, marginTop: 6 }}>{t('onb.newLinkError')}</p>}
            </div>
            <a href={`https://wa.me/?text=${encodeURIComponent(t('onb.waText', { link: inviteLink }))}`} target="_blank" rel="noopener noreferrer"
              style={{ ...btnPrimary, textAlign: 'center', textDecoration: 'none', display: 'block' }}>{t('onb.whatsapp')}</a>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={copyLink} style={btnGhost}>
                {copied ? t('onb.copied') : t('onb.copy')}
              </button>
              <button onClick={() => router.push('/dashboard')} style={btnGhost}>
                {t('onb.dashboard')}
              </button>
            </div>
            <p style={{ color: 'var(--ink-dim)', fontSize: 14, lineHeight: 1.5 }}>{t('onb.shareHint')}</p>

            <div style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}>
              <div style={{ fontFamily: 'var(--mono)', fontSize: 14, color: 'var(--ink-dim)', marginBottom: 6 }}>{t('onb.plan')}</div>
              <p style={{ color: 'var(--ink-dim)', fontSize: 14, lineHeight: 1.5 }}>{t('onb.planBody')}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
