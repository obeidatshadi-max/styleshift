'use client'
import type { VoiceStats } from '@/lib/voice-stats'

import { useLang } from '@/lib/i18n'
import { useDashT, dashDate, type DashKey } from '@/lib/i18n-dashboard'

interface Props {
  stats: VoiceStats
  reps: { id: string; name: string | null }[]
}

export default function VoicePracticePanel({ stats, reps }: Props) {
  const t = useDashT()
  const { lang } = useLang()
  const sp = lang === 'ar' ? 'normal' : '.15em'
  if (stats.totalSessions === 0) {
    return (
      <div style={{ color: 'var(--ink-dim)', fontSize: 12.5, lineHeight: 1.5 }}>
        {t('voice.empty')}
      </div>
    )
  }

  const th: React.CSSProperties = { textAlign: 'start', fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: lang === 'ar' ? 'normal' : '.1em', textTransform: 'uppercase', color: 'var(--ink-dim)', padding: '0 8px 8px' }
  const td: React.CSSProperties = { fontSize: 13, padding: '8px', borderTop: '1px solid var(--line)' }

  const practicedReps = reps
    .map(r => ({ ...r, ...stats.byRep.get(r.id) }))
    .filter((r): r is typeof r & { sessionsCompleted: number; lastPracticed: string } => !!r.sessionsCompleted)
    .sort((a, b) => b.sessionsCompleted - a.sessionsCompleted)
  const silentCount = reps.length - practicedReps.length

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <div style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: sp, textTransform: 'uppercase', color: 'var(--ink-dim)', marginBottom: 8 }}>{t('voice.byMode')}</div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>{t('voice.mode')}</th><th style={th}>{t('voice.completed')}</th><th style={th}>{t('voice.errors')}</th></tr></thead>
            <tbody>
              {stats.byMode.map(m => (
                <tr key={m.mode}>
                  <td style={td}>{t(`voice.mode.${m.mode}` as DashKey)}</td>
                  <td style={{ ...td, fontFamily: 'var(--mono)', color: 'var(--cyan)' }}>{m.sessionsCompleted}</td>
                  <td style={{ ...td, fontFamily: 'var(--mono)', color: m.errorEvents > 0 ? 'var(--red)' : 'var(--ink-dim)' }}>{m.errorEvents}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {stats.byLang.some(l => l.sessionsCompleted + l.errorEvents > 0) && (
        <div>
          <div style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: sp, textTransform: 'uppercase', color: 'var(--ink-dim)', marginBottom: 8 }}>{t('voice.byLang')}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {stats.byLang.map(l => {
              const total = l.sessionsCompleted + l.errorEvents
              const errorRate = total ? Math.round((l.errorEvents / total) * 100) : 0
              return (
                <div key={l.lang} style={{ flex: '1 1 140px', border: '1px solid var(--line)', borderRadius: 10, padding: '9px 12px', background: 'var(--surface-subtle)' }}>
                  <div style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: sp, textTransform: 'uppercase', color: 'var(--ink-dim)', marginBottom: 4 }}>{l.lang === 'ar' ? t('voice.lang.ar') : t('voice.lang.en')}</div>
                  <div style={{ fontSize: 13 }}>
                    {t('voice.langLine', { n: l.sessionsCompleted })} · <span style={{ color: errorRate > 20 ? 'var(--red)' : 'var(--ink-dim)' }}>{t('voice.errorRate', { n: errorRate })}</span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {practicedReps.length > 0 && (
        <div>
          <div style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: sp, textTransform: 'uppercase', color: 'var(--ink-dim)', marginBottom: 8 }}>{t('voice.byRep')}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {practicedReps.map(r => (
              <div key={r.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '8px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface-subtle)' }}>
                <span style={{ fontSize: 13 }}>{r.name ?? t('dash.rep')}</span>
                <span style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-dim)' }}>
                  {t(r.sessionsCompleted === 1 ? 'voice.repLineOne' : 'voice.repLine', { n: r.sessionsCompleted, date: dashDate(r.lastPracticed, lang) })}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {silentCount > 0 && (
        <div style={{ fontSize: 12, color: 'var(--amber)' }}>
          {t(silentCount === 1 ? 'voice.silentOne' : 'voice.silent', { n: silentCount })}
        </div>
      )}
    </div>
  )
}
