'use client'
import { useEffect, useState } from 'react'
import type { BoardRow } from '@/lib/improvement/server'
import type { RoadmapItem } from '@/lib/improvement'
import { useDashT, type DashKey } from '@/lib/i18n-dashboard'

// Manager view of the Behavioral Improvement Engine: per rep, what the roadmap says to work on,
// what has been assigned, and the THREE evidence streams side by side - measured in practice,
// reported by the rep, and confirmed in the field by a manager. English-only, like the rest of
// the dashboard. A manager can assign a roadmap item, record a field confirmation, or close it.

const card: React.CSSProperties = { border: '1px solid var(--line)', borderRadius: 10, padding: '10px 12px', background: 'var(--surface-subtle)' }
const chip = (c: string): React.CSSProperties => ({ fontFamily: 'var(--mono)', fontSize: 11, padding: '1px 7px', borderRadius: 999, border: `1px solid ${c}`, color: c })

function dueIn(days: number): string {
  const d = new Date(Date.now() + days * 86400000)
  return d.toISOString().slice(0, 10)
}

export default function ImprovementBoardPanel({ initial }: { initial?: BoardRow[] }) {
  const [rows, setRows] = useState<BoardRow[] | null>(initial ?? null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const t = useDashT()
  const lbl = (group: string, k: string) => t(`imp.${group}.${k}` as DashKey)

  async function load() {
    const res = await fetch('/api/improvement/board').catch(() => null)
    if (res?.ok) setRows((await res.json()).reps)
  }
  useEffect(() => { if (!initial) void load() }, [initial])

  async function act(key: string, url: string, method: string, body: unknown) {
    setBusy(key); setError(null)
    try {
      const res = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      if (!res.ok) setError(t('imp.error'))
      else await load()
    } finally { setBusy(null) }
  }

  const assign = (repId: string, it: RoadmapItem) => act(`a:${repId}:${it.id}`, '/api/improvement/followups', 'POST', {
    repId, metricKey: it.metricKey, source: it.source, drillKind: it.drill.kind,
    objectionType: it.drill.objectionType, clearStep: it.drill.clearStep, dueDate: dueIn(7),
  })

  if (!rows) return <div style={{ color: 'var(--ink-dim)', fontSize: 13 }}>{t('pin.loading')}</div>
  if (rows.length === 0) return <div style={{ color: 'var(--ink-dim)', fontSize: 13 }}>{t('pin.noReps')}</div>

  return (
    <div data-testid="improvement-board" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {error && <div role="alert" style={{ color: 'var(--red)', fontSize: 13 }}>{error}</div>}
      {rows.map(({ repId, name, report, followups }) => (
        <div key={repId} style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 13.5 }}>{name ?? t('dash.rep')}</strong>
            <span style={{ fontSize: 12, color: 'var(--ink-dim)' }}>
              {t('imp.measured', { n: report.evidence.observedPractice.sessions })}
            </span>
          </div>

          {report.roadmap.items.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-dim)', fontFamily: 'var(--mono)', textTransform: 'uppercase', letterSpacing: '.1em' }}>{t('imp.suggested')}</div>
              {report.roadmap.items.map(it => {
                const alreadyOpen = followups.some(f => !f.closedAt && f.metricKey === it.metricKey && f.drillKind === it.drill.kind
                  && f.objectionType === it.drill.objectionType && f.clearStep === it.drill.clearStep)
                return (
                  <div key={it.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', marginTop: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 13, lineHeight: 1.5 }}>
                      <strong>{it.metricKey ? lbl('metric', it.metricKey) : lbl('drill', it.drill.kind)}</strong>
                      {it.reason !== 'needs_more_data' && <> · {lbl('drill', it.drill.kind)}{it.drill.clearStep ? ` · ${t(`step.${it.drill.clearStep}` as DashKey)}` : ''}</>} · {lbl('reason', it.reason)} <span style={{ color: 'var(--ink-dim)' }}>({lbl('confidence', it.confidence)})</span>
                    </span>
                    {it.reason !== 'needs_more_data' && (
                      <button disabled={alreadyOpen || busy === `a:${repId}:${it.id}`} onClick={() => assign(repId, it)}>
                        {alreadyOpen ? t('imp.assigned') : t('imp.assign')}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {followups.length > 0 && (
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 11, color: 'var(--ink-dim)', fontFamily: 'var(--mono)', textTransform: 'uppercase', letterSpacing: '.1em' }}>{t('imp.followups')}</div>
              {followups.map(f => {
                const s = report.followups.find(x => x.followupId === f.id)
                if (!s) return null
                return (
                  <div key={f.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
                    <div style={{ fontSize: 13 }}>
                      <strong>{f.metricKey ? lbl('metric', f.metricKey) : lbl('drill', f.drillKind)}</strong> · {lbl('drill', f.drillKind)}
                      {f.baselineValue !== null && <span style={{ color: 'var(--ink-dim)' }}> · {t('imp.startedAt', { n: f.baselineValue })}</span>}
                      {f.dueDate && <span style={{ color: s.overdue ? 'var(--red)' : 'var(--ink-dim)' }}> · {s.overdue ? t('imp.overdue') : t('imp.due', { date: f.dueDate })}</span>}
                      {!f.acknowledgedAt && !f.closedAt && <span style={{ color: 'var(--ink-dim)' }}> · {t('imp.notSeenByRep')}</span>}
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                      <span style={chip('var(--purple)')}>{t('imp.practice', { status: lbl('status', s.practice.status) })}
                        {s.practice.change !== null ? ` (${s.practice.change > 0 ? '+' : ''}${s.practice.change})` : ''} · {t('imp.sessions', { n: s.practice.sessionsAfter })}</span>
                      <span style={chip('var(--cyan)')}>{t('imp.repReported', { seen: s.selfReported.seen, notSeen: s.selfReported.notSeen })}</span>
                      <span style={chip('var(--green)')}>{t('imp.confirmed', { seen: s.verified.seen, notSeen: s.verified.notSeen })}</span>
                    </div>
                    {!f.closedAt && (
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                        <button disabled={busy === f.id} onClick={() => act(f.id, '/api/improvement/field-checks', 'POST', { followupId: f.id, kind: 'verified', observed: 'seen' })}>{t('imp.saw')}</button>
                        <button disabled={busy === f.id} onClick={() => act(f.id, '/api/improvement/field-checks', 'POST', { followupId: f.id, kind: 'verified', observed: 'not_seen' })}>{t('imp.didNotSee')}</button>
                        <button disabled={busy === f.id} onClick={() => act(f.id, '/api/improvement/followups', 'PATCH', { id: f.id, action: 'close' })}>{t('imp.close')}</button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {report.caveats.length > 0 && (
            <ul style={{ margin: '8px 0 0', paddingInlineStart: 16, fontSize: 12, color: 'var(--ink-dim)', lineHeight: 1.6 }}>
              {report.caveats.map(c => <li key={c}>{lbl('caveat', c)}</li>)}
            </ul>
          )}
        </div>
      ))}
    </div>
  )
}
