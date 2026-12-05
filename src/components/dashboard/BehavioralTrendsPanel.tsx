'use client'
import type { RepBehavioralTrends } from '@/lib/behavioral-trends-dashboard'
import type { GravityMetricKey } from '@/lib/behavioral-gravity'
import type { ObjectionType, ClearStep } from '@/lib/voice-partner-core'
import { useLang } from '@/lib/i18n'
import { useDashT } from '@/lib/i18n-dashboard'
import { localizeInsight } from '@/lib/mastermind-localize'

// Manager-dashboard panel for AI Doctor Phase 5 (Behavioral Gravity +
// Unused Resource Detector). Server-rendered — data is fetched in
// dashboard/page.tsx via getBehavioralTrendsForReps and handed down as
// props, same convention as VoicePracticePanel/SkillHeatmap. Dashboard is
// English-only by existing convention (see CoachingQueuePanel's comment:
// "the dashboard is English; reps see localized names in-game") — no i18n
// keys added here, matching that.


interface Props {
  reps: { id: string; name: string | null }[]
  trendsByRep: Map<string, RepBehavioralTrends>
}

const cardStyle: React.CSSProperties = {
  border: '1px solid var(--line)', borderRadius: 10, padding: '10px 12px', background: 'var(--surface-subtle)',
}
const repNameStyle: React.CSSProperties = { fontSize: 13.5, fontWeight: 700 }
const metaStyle: React.CSSProperties = { fontSize: 12, color: 'var(--ink-dim)', marginTop: 4, lineHeight: 1.5 }
const sectionLabelStyle: React.CSSProperties = {
  fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '.15em', textTransform: 'uppercase', color: 'var(--ink-dim)', marginBottom: 8,
}

export default function BehavioralTrendsPanel({ reps, trendsByRep }: Props) {
  const t = useDashT()
  const { lang } = useLang()
  const obj = (o: ObjectionType) => t(`obj.${o}`)
  const step = (c: ClearStep) => t(`step.${c}`)
  const metric = (m: GravityMetricKey) => t(`metric.${m}`)
  const label = { ...sectionLabelStyle, letterSpacing: lang === 'ar' ? 'normal' : sectionLabelStyle.letterSpacing }
  const gravityRows = reps
    .map(r => ({ rep: r, patterns: trendsByRep.get(r.id)?.gravity?.patterns ?? [] }))
    .filter(r => r.patterns.length > 0)

  const unusedRows = reps
    .map(r => ({ rep: r, findings: trendsByRep.get(r.id)?.unusedResources ?? [] }))
    .filter(r => r.findings.length > 0)

  const mastermindRows = reps
    .map(r => ({ rep: r, insights: trendsByRep.get(r.id)?.mastermindInsights ?? [] }))
    .filter(r => r.insights.length > 0)

  const anyRepHasEnoughHistory = reps.some(r => (trendsByRep.get(r.id)?.gravity?.overallSessionCount ?? 0) > 0)

  if (!anyRepHasEnoughHistory) {
    return (
      <div style={{ color: 'var(--ink-dim)', fontSize: 12.5, lineHeight: 1.5 }}>
        {t('trends.empty')}
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <div style={label}>{t('trends.gravity')}</div>
        {gravityRows.length === 0 ? (
          <div style={{ color: 'var(--ink-dim)', fontSize: 12.5 }}>{t('trends.gravityNone')}</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {gravityRows.map(({ rep, patterns }) => (
              <div key={rep.id} style={cardStyle}>
                <div style={repNameStyle}>{rep.name ?? t('dash.rep')}</div>
                {patterns.map(p => (
                  <div key={p.trigger} style={metaStyle}>
                    {t('trends.gravityLine', {
                      objection: obj(p.trigger), metric: metric(p.metric), deviation: `${p.deviationPct > 0 ? '+' : ''}${p.deviationPct}`,
                      winRate: p.winRate, baseline: p.baselineWinRate, gap: p.winRateGapPts, n: p.sessionCount,
                    })}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <div style={label}>{t('trends.unused')}</div>
        {unusedRows.length === 0 ? (
          <div style={{ color: 'var(--ink-dim)', fontSize: 12.5 }}>{t('trends.unusedNone')}</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {unusedRows.map(({ rep, findings }) => (
              <div key={rep.id} style={cardStyle}>
                <div style={repNameStyle}>{rep.name ?? t('dash.rep')}</div>
                {findings.map(f => (
                  <div key={f.step} style={metaStyle}>
                    {t('trends.unusedLine', {
                      step: step(f.step), proven: obj(f.provenContext), provenRate: f.provenRate, provenN: f.provenSessionCount,
                      under: obj(f.underusedContext), underRate: f.underusedRate, underN: f.underusedSessionCount,
                    })}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <div style={label}>{t('trends.mastermind')}</div>
        {mastermindRows.length === 0 ? (
          <div style={{ color: 'var(--ink-dim)', fontSize: 12.5 }}>{t('trends.mastermindNone')}</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {mastermindRows.map(({ rep, insights }) => (
              <div key={rep.id} style={cardStyle}>
                <div style={repNameStyle}>{rep.name ?? t('dash.rep')}</div>
                {insights.map(raw => localizeInsight(raw, lang)).map((insight, i) => (
                  <div key={i} style={{ ...metaStyle, marginTop: i === 0 ? 4 : 10, paddingTop: i === 0 ? 0 : 10, borderTop: i === 0 ? undefined : '1px solid var(--line)' }}>
                    <div><strong>{t('trends.observation')}</strong> {insight.observation}</div>
                    <div><strong>{t('trends.pattern')}</strong> {insight.pattern}</div>
                    <div><strong>{t('trends.impact')}</strong> {insight.impact}</div>
                    <div><strong>{t('trends.alternative')}</strong> {insight.alternative}</div>
                    <div><strong>{t('trends.experiment')}</strong> {insight.experiment.label}</div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
