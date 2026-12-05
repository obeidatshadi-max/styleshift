'use client'
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n'
import type { CapabilityReport, DimensionResult } from '@/lib/capability-iq'
import { CAPABILITY_DIMENSIONS } from '@/scoring/capability'
import { useBehaviorLabel, useDimensionLabel } from '@/lib/methodology-client'
import { card, sectionLabel, bodyText, smallLabel, ghostBtn } from './TextSimulation'

const BAND_COLOR = { developing: 'var(--red)', building: 'var(--amber, #e8c060)', strong: 'var(--cyan)', advanced: 'var(--green)' } as const

function Row({ r, sessions }: { r: DimensionResult; sessions: number }) {
  const t = useT()
  const label = useBehaviorLabel()
  const dimensionLabel = useDimensionLabel()
  const [open, setOpen] = useState(false)
  const name = dimensionLabel(r.dimension)

  if (r.status === 'insufficient_evidence') {
    return (
      <li style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 12 }}>
        <div style={{ fontWeight: 700 }}>{name}</div>
        <div style={{ ...bodyText, color: 'var(--ink-dim)' }}>
          {t('cap.insufficient', { events: r.eventsUsed, needEvents: r.needed.events, sessions: r.sessionsUsed, needSessions: r.needed.sessions })}
        </div>
      </li>
    )
  }
  const color = BAND_COLOR[r.band]
  return (
    <li style={{ border: `1px solid ${color}`, borderRadius: 12, padding: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <div style={{ fontWeight: 700 }}>{name}</div>
        <div style={{ fontFamily: 'var(--mono)', color }}>{t(`cap.band.${r.band}`)} · {r.score}/100</div>
      </div>
      <div style={smallLabel}>{t(`cap.conf.${r.confidence}`)} · {t(`cap.trend.${r.trend}`)}</div>
      {r.limit && <div style={{ ...bodyText, color: 'var(--ink-dim)', marginTop: 6 }}>{t(`cap.limit.${r.limit}`)}</div>}
      <button onClick={() => setOpen(o => !o)} aria-expanded={open} style={{ ...ghostBtn, marginTop: 8, padding: '6px 10px' }}>{t('cap.why')} {open ? '▲' : '▼'}</button>
      {open && (
        <div style={{ marginTop: 8 }}>
          <div style={{ ...smallLabel, marginBottom: 6 }}>{t('cap.basis', { events: r.eventsUsed, sessions: r.sessionsUsed, total: sessions })}</div>
          {(['helped', 'hurt'] as const).map(side => r.evidence[side].length > 0 && (
            <div key={side} style={{ marginBottom: 8 }}>
              <div style={{ ...smallLabel, color: side === 'helped' ? 'var(--green)' : 'var(--red)' }}>{t(`cap.${side}`)}</div>
              <ul style={{ margin: 0, paddingInlineStart: 18 }}>
                {r.evidence[side].map((e, i) => (
                  <li key={i} style={bodyText}>
                    {label(e.behavior)}
                    {e.quote && <span dir="auto" style={{ color: 'var(--ink-dim)' }}> - “{e.quote}”</span>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </li>
  )
}

/** Home card: six capability dimensions from the rep's own scored simulations.
 * Each is shown only when there is enough evidence, as a rounded band with
 * confidence and trend, and can be opened to see the behaviors and the rep's
 * own words behind it. Silent when the feature is off or there is no history. */
export default function CapabilityCard() {
  const t = useT()
  const dimensionLabel = useDimensionLabel()
  const [report, setReport] = useState<CapabilityReport | null>(null)

  useEffect(() => {
    let live = true
    fetch('/api/progress/capability').then(r => (r.ok ? r.json() : null)).then(d => { if (live && d?.dimensions) setReport(d as CapabilityReport) }).catch(() => {})
    return () => { live = false }
  }, [])

  if (!report || report.sessionsConsidered === 0) return null
  // Capabilities still short of evidence share one line instead of repeating the same notice per row.
  const ready = CAPABILITY_DIMENSIONS.filter(d => report.dimensions[d].status !== 'insufficient_evidence')
  const waiting = CAPABILITY_DIMENSIONS.filter(d => report.dimensions[d].status === 'insufficient_evidence')
  const sessionsShort = Math.max(0, ...waiting.map(d => { const r = report.dimensions[d]; return r.status === 'insufficient_evidence' ? r.needed.sessions - r.sessionsUsed : 0 }))
  return (
    <div style={card}>
      <div style={sectionLabel}>{t('cap.title')}</div>
      {ready.length > 0 && (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {ready.map(d => <Row key={d} r={report.dimensions[d]} sessions={report.sessionsConsidered} />)}
        </ul>
      )}
      {waiting.length > 0 && (
        <div data-testid="cap-waiting" style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 12, marginTop: ready.length > 0 ? 10 : 0 }}>
          <div style={{ ...bodyText, color: 'var(--ink-dim)' }}>{t('cap.waiting', { names: waiting.map(dimensionLabel).join(' · ') })}</div>
          <div style={{ ...bodyText, color: 'var(--ink-dim)', marginTop: 4 }}>
            {sessionsShort > 0 ? t('cap.waitingSessions', { n: sessionsShort }) : t('cap.waitingMore')}
          </div>
        </div>
      )}
      <div style={{ ...smallLabel, marginTop: 10 }}>{t('cap.note', { n: report.sessionsConsidered })}</div>
    </div>
  )
}
