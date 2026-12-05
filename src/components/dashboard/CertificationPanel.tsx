'use client'
import { useEffect, useMemo, useState } from 'react'
import {
  CERTIFICATION_WINDOW_DAYS, CHECK_LABEL, CRITERIA_KEYS, DEFAULT_CRITERIA, evaluate, parseCriteria, type CheckKey, type Criteria, type Evidence,
} from '@/lib/certification'
import { useLang } from '@/lib/i18n'
import { useDashT, type DashKey } from '@/lib/i18n-dashboard'
import { serverErrorAr } from '@/lib/server-errors-ar'

// Manager view: set the requirements, see each rep against them, issue or withdraw certificates,
// and read the audit trail. English only, like the other dashboard panels.

interface RepRow { id: string; name: string | null; evidence: Evidence }
interface Certificate {
  id: string; repId: string; repName: string; program: string; criteriaMet: boolean; exceptionReason: string | null
  verifyCode: string; issuedAt: string; revokedAt: string | null; revokeReason: string | null
}
interface AuditEvent { id: number; actor: string | null; action: string; details: Record<string, unknown> | null; at: string }
interface Overview { windowDays: number; reps: RepRow[]; certificates: Certificate[]; audit: AuditEvent[] }

const box: React.CSSProperties = { border: '1px solid var(--line)', borderRadius: 10, padding: '10px 12px' }
const input: React.CSSProperties = { padding: 8, background: 'var(--panel)', color: 'var(--ink)', border: '1px solid var(--line)', borderRadius: 8, width: '100%' }
const chip = (ok: boolean): React.CSSProperties => ({ fontFamily: 'var(--mono)', fontSize: 12, padding: '2px 8px', borderRadius: 999, border: `1px solid ${ok ? 'var(--green)' : 'var(--red)'}`, color: ok ? 'var(--green)' : 'var(--red)', whiteSpace: 'nowrap' })
const loc = (lang: 'en' | 'ar') => (lang === 'ar' ? 'ar-IQ-u-nu-latn' : 'en-GB')

export function describeEvent(e: AuditEvent, lang: 'en' | 'ar' = 'en'): string {
  const d = e.details ?? {}
  const program = String(d.program ?? '')
  const rep = String(d.rep_name ?? '')
  if (lang === 'ar') {
    if (e.action === 'certification.issued')
      return `مُنحت شهادة «${program}» إلى ${rep}${d.exception_reason ? ` استثناءً: ${String(d.exception_reason)}` : ''}`
    if (e.action === 'certification.revoked') return `سُحبت شهادة «${program}» من ${rep}: ${String(d.reason ?? '')}`
    return e.action
  }
  if (e.action === 'certification.issued')
    return `Issued “${program}” to ${rep}${d.exception_reason ? ` as an exception: ${String(d.exception_reason)}` : ''}`
  if (e.action === 'certification.revoked') return `Withdrew “${program}” from ${rep}: ${String(d.reason ?? '')}`
  return e.action
}

export default function CertificationPanel({ initial }: { initial?: Overview }) {
  const [data, setData] = useState<Overview | null>(initial ?? null)
  const [failed, setFailed] = useState(false)
  const [program, setProgram] = useState('Field Ready')
  const [criteria, setCriteria] = useState<Criteria>(DEFAULT_CRITERIA)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [exceptionFor, setExceptionFor] = useState<string | null>(null)
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const t = useDashT()
  const { lang } = useLang()
  const day = (s: string) => new Date(s).toLocaleDateString(loc(lang), { day: 'numeric', month: 'short', year: 'numeric' })
  const time = (s: string) => new Date(s).toLocaleString(loc(lang), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const checkLabel = (k: CheckKey) => (lang === 'ar' ? t(`cert.check.${k}` as DashKey, { days: CERTIFICATION_WINDOW_DAYS }) : CHECK_LABEL[k])
  const parseError = (msg: string) => {
    if (lang !== 'ar') return msg
    if (msg === 'Set at least one requirement') return t('cert.err.none')
    if (msg === 'Criteria are missing') return t('cert.err.missing')
    const m = /^Invalid value for (\w+)$/.exec(msg)
    return m && (CRITERIA_KEYS as readonly string[]).includes(m[1]) ? t('cert.err.invalid', { field: checkLabel(m[1] as CheckKey) }) : msg
  }

  async function load() {
    try {
      const res = await fetch('/api/certifications', { cache: 'no-store' })
      if (!res.ok) { setFailed(true); return }
      setData(await res.json()); setFailed(false)
    } catch { setFailed(true) }
  }
  useEffect(() => { if (!initial) void load() }, [initial]) // eslint-disable-line react-hooks/exhaustive-deps

  const parsed = useMemo(() => parseCriteria(criteria), [criteria])
  const programKey = program.trim().toLowerCase()
  const live = (repId: string) => data?.certificates.find(c => c.repId === repId && !c.revokedAt && c.program.trim().toLowerCase() === programKey)

  async function send(method: 'POST' | 'PATCH', body: unknown, key: string, done: string) {
    setBusy(key); setMessage('')
    try {
      const res = await fetch('/api/certifications', { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const out = await res.json().catch(() => ({})) as { error?: string }
      if (!res.ok) {
        setMessage(out.error === 'already_certified' ? t('cert.already')
          : out.error === 'criteria_not_met' ? t('cert.notMet')
          : out.error ? (lang === 'ar' ? serverErrorAr(out.error) : out.error) : t('cert.saveFailed'))
        return
      }
      setMessage(done); setExceptionFor(null); await load()
    } catch { setMessage(t('cert.saveFailed')) } finally { setBusy(null) }
  }

  if (failed) return <p role="alert">{t('cert.loadFailed')}</p>
  if (!data) return <p role="status">{t('pin.loading')}</p>

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <section aria-label={t('cert.requirements')} style={box}>
        <label style={{ display: 'block', fontSize: 14, marginBottom: 10 }}>{t('cert.name')}
          <input style={{ ...input, marginTop: 4 }} maxLength={120} value={program} onChange={e => setProgram(e.target.value)} />
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 10 }}>
          {CRITERIA_KEYS.map((k: CheckKey) => (
            <label key={k} style={{ fontSize: 13 }}>{checkLabel(k)}
              <input type="number" min={0} style={{ ...input, marginTop: 4 }} value={criteria[k]}
                onChange={e => setCriteria({ ...criteria, [k]: e.target.value === '' ? Number.NaN : Number(e.target.value) })} />
            </label>
          ))}
        </div>
        <p style={{ fontSize: 13, color: 'var(--ink-dim)', margin: '8px 0 0' }}>
          {t('cert.explain', { days: data.windowDays })}
          {!parsed.ok && <strong style={{ color: 'var(--red)' }}> {parseError(parsed.error)}.</strong>}
        </p>
      </section>

      {data.reps.length === 0 && <p style={{ color: 'var(--ink-dim)' }}>{t('pin.noReps')}</p>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {data.reps.map(rep => {
          const eligibility = parsed.ok ? evaluate(rep.evidence, parsed.criteria) : null
          const held = live(rep.id)
          return (
            <article key={rep.id} style={box}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <strong>{rep.name ?? t('dash.rep')}</strong>
                {held ? <span style={chip(true)}>{t('cert.certified', { date: day(held.issuedAt) })}</span>
                  : eligibility && <span style={chip(eligibility.met)}>{eligibility.met ? t('cert.eligible') : t('cert.notYet')}</span>}
              </div>
              {eligibility && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '8px 0' }}>
                  {eligibility.checks.map(c => (
                    <span key={c.key} style={chip(c.passed)}>{checkLabel(c.key)}: {c.actual ?? t('cert.noData')} / {c.required}</span>
                  ))}
                </div>
              )}
              {!held && eligibility && (
                eligibility.met ? (
                  <button disabled={busy === rep.id || !program.trim()} onClick={() => send('POST', { repId: rep.id, programName: program, criteria }, rep.id, t('cert.issued', { name: rep.name ?? t('pin.theRep') }))}>{t('cert.issue')}</button>
                ) : exceptionFor === rep.id ? (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input aria-label={t('cert.exceptionFor', { name: rep.name ?? t('pin.theRep') })} style={{ ...input, flex: '1 1 240px', width: 'auto' }} maxLength={500} placeholder={t('cert.whyException')}
                      value={reasons[rep.id] ?? ''} onChange={e => setReasons({ ...reasons, [rep.id]: e.target.value })} />
                    <button disabled={busy === rep.id || !(reasons[rep.id] ?? '').trim() || !program.trim()}
                      onClick={() => send('POST', { repId: rep.id, programName: program, criteria, exceptionReason: reasons[rep.id] }, rep.id, t('cert.exceptionIssued', { name: rep.name ?? t('pin.theRep') }))}>{t('cert.issueException')}</button>
                    <button onClick={() => setExceptionFor(null)}>{t('assign.cancel')}</button>
                  </div>
                ) : <button onClick={() => setExceptionFor(rep.id)}>{t('cert.issueExceptionOpen')}</button>
              )}
            </article>
          )
        })}
      </div>
      <p role="status" style={{ minHeight: 20 }}>{message}</p>

      <section aria-label={t('cert.issuedTitle')}>
        <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>{t('cert.issuedTitle')}</h3>
        {data.certificates.length === 0 && <p style={{ color: 'var(--ink-dim)' }}>{t('cert.noneYet')}</p>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {data.certificates.map(c => (
            <article key={c.id} style={box}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <span><strong>{c.repName}</strong> · {c.program} · {day(c.issuedAt)}{!c.criteriaMet && ` · ${t('cert.exceptionTag')}`}</span>
                <span style={chip(!c.revokedAt)}>{c.revokedAt ? t('cert.withdrawnOn', { date: day(c.revokedAt) }) : t('cert.valid')}</span>
              </div>
              {c.exceptionReason && <div style={{ fontSize: 13, color: 'var(--ink-dim)', marginTop: 4 }}>{t('cert.exception')} {c.exceptionReason}</div>}
              {c.revokeReason && <div style={{ fontSize: 13, color: 'var(--ink-dim)', marginTop: 4 }}>{t('cert.reasonWithdrawn')} {c.revokeReason}</div>}
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
                <a href={`/verify/${c.verifyCode}`} target="_blank" rel="noreferrer" style={{ color: 'var(--cyan)' }}>{t('cert.open')}</a>
                {!c.revokedAt && <>
                  <input aria-label={t('cert.withdrawFor', { name: c.repName })} style={{ ...input, flex: '1 1 220px', width: 'auto' }} maxLength={500} placeholder={t('cert.withdrawReason')}
                    value={reasons[c.id] ?? ''} onChange={e => setReasons({ ...reasons, [c.id]: e.target.value })} />
                  <button disabled={busy === c.id || !(reasons[c.id] ?? '').trim()}
                    onClick={() => send('PATCH', { id: c.id, reason: reasons[c.id] }, c.id, t('cert.withdrawnMsg'))}>{t('cert.withdraw')}</button>
                </>}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section aria-label={t('cert.audit')}>
        <h3 style={{ fontSize: 15, margin: '0 0 4px' }}>{t('cert.audit')}</h3>
        <p style={{ fontSize: 13, color: 'var(--ink-dim)', margin: '0 0 8px' }}>{t('cert.auditHint')}</p>
        {data.audit.length === 0 && <p style={{ color: 'var(--ink-dim)' }}>{t('cert.noEvents')}</p>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {data.audit.map(e => (
            <div key={e.id} style={{ ...box, fontSize: 14, lineHeight: 1.5 }}>
              <span style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-dim)' }}>{time(e.at)} · {e.actor ?? t('cert.unknown')}</span>
              <div>{describeEvent(e, lang)}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
