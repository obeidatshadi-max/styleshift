'use client'
import { useEffect, useState } from 'react'
import { useDashT } from '@/lib/i18n-dashboard'

// Manager view: give a rep who forgot their PIN a new one. English only, like the other dashboard panels.

interface RepRow { id: string; name: string | null; kind: 'mobile' | 'email'; mobile: string | null }
interface Issued { repName: string | null; mobile: string; pin: string }

const box: React.CSSProperties = { border: '1px solid var(--line)', borderRadius: 10, padding: '10px 12px' }

export default function RepPinPanel({ initial }: { initial?: RepRow[] }) {
  const [reps, setReps] = useState<RepRow[] | null>(initial ?? null)
  const [failed, setFailed] = useState(false)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [issued, setIssued] = useState<Issued | null>(null)
  const [message, setMessage] = useState('')
  const [copied, setCopied] = useState(false)
  const t = useDashT()

  useEffect(() => {
    if (initial) return
    fetch('/api/rep-pins', { cache: 'no-store' }).then(r => (r.ok ? r.json() : Promise.reject())).then(d => setReps(d.reps)).catch(() => setFailed(true))
  }, [initial])

  async function reset(rep: RepRow) {
    setBusy(rep.id); setMessage(''); setIssued(null); setCopied(false)
    try {
      const res = await fetch('/api/rep-pins', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ repId: rep.id }) })
      const out = await res.json().catch(() => ({})) as { pin?: string; repName?: string | null; mobile?: string; error?: string }
      if (!res.ok || !out.pin) {
        setMessage(res.status === 429 ? t('pin.tooMany') : out.error === 'not_a_pin_account' ? t('pin.emailRep') : t('pin.failed'))
        return
      }
      setIssued({ repName: out.repName ?? rep.name, mobile: out.mobile ?? rep.mobile ?? '', pin: out.pin })
      setConfirming(null)
    } catch { setMessage(t('pin.failed')) } finally { setBusy(null) }
  }

  async function copy(pin: string) {
    try { await navigator.clipboard.writeText(pin); setCopied(true) } catch { setCopied(false) }
  }

  if (failed) return <p role="alert">{t('pin.loadFailed')}</p>
  if (!reps) return <p role="status">{t('pin.loading')}</p>
  if (reps.length === 0) return <p style={{ color: 'var(--ink-dim)' }}>{t('pin.noReps')}</p>

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <p style={{ fontSize: 13, color: 'var(--ink-dim)', margin: 0 }}>
        {t('pin.intro')}
      </p>

      {issued && (
        <section role="status" aria-label={t('pin.newPinLabel')} style={{ ...box, borderColor: 'var(--green)' }}>
          <div style={{ fontSize: 14 }}>{t('pin.newPinFor')} <strong>{issued.repName ?? t('pin.theRep')}</strong>{issued.mobile && <> <span dir="ltr">{t('pin.mobile', { mobile: issued.mobile })}</span></>}:</div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', margin: '8px 0', flexWrap: 'wrap' }}>
            <code data-testid="new-pin" style={{ fontFamily: 'var(--mono)', fontSize: 28, letterSpacing: '.2em', direction: 'ltr' }}>{issued.pin}</code>
            <button type="button" onClick={() => void copy(issued.pin)}>{copied ? t('pin.copied') : t('pin.copy')}</button>
          </div>
          <div style={{ fontSize: 13, color: 'var(--ink-dim)' }}>{t('pin.private')}</div>
          <button type="button" style={{ marginTop: 8 }} onClick={() => { setIssued(null); setCopied(false) }}>{t('pin.done')}</button>
        </section>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {reps.map(rep => (
          <article key={rep.id} style={box}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <span><strong>{rep.name ?? t('dash.rep')}</strong>{rep.mobile && <span style={{ color: 'var(--ink-dim)', fontSize: 13 }}> · {rep.mobile}</span>}</span>
              {rep.kind === 'mobile'
                ? confirming === rep.id
                  ? <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <span style={{ fontSize: 13 }}>{t('pin.confirm', { name: rep.name ?? t('pin.thisRep') })}</span>
                      <button type="button" disabled={busy === rep.id} onClick={() => void reset(rep)}>{t('pin.yes')}</button>
                      <button type="button" disabled={busy === rep.id} onClick={() => setConfirming(null)}>{t('pin.cancel')}</button>
                    </span>
                  : <button type="button" onClick={() => { setConfirming(rep.id); setMessage('') }}>{t('pin.reset')}</button>
                : <span style={{ fontSize: 13, color: 'var(--ink-dim)' }}>{t('pin.email')}</span>}
            </div>
          </article>
        ))}
      </div>
      <p role="alert" style={{ minHeight: 20, margin: 0, color: 'var(--red)' }}>{message}</p>
    </div>
  )
}
