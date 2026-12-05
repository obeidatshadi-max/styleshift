'use client'
import type { SharedItem } from '@/lib/manager-share'
import { useLang } from '@/lib/i18n'
import { useDashT, dashDate } from '@/lib/i18n-dashboard'

const label: React.CSSProperties = { fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '.15em', textTransform: 'uppercase', color: 'var(--ink-dim)' }

/**
 * What reps chose to share with their manager. Each item shows only the coaching report, never a
 * rep's own written account or a transcript. Reps can stop sharing at any time, which removes the
 * item here on the next load.
 */
export default function SharedByRepsPanel({ items, repNames }: { items: SharedItem[]; repNames: Record<string, string | null> }) {
  const t = useDashT()
  const { lang } = useLang()
  if (items.length === 0) {
    return <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--ink-dim)', margin: 0 }}>{t('shared.empty')}</p>
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {items.map(item => (
        <article key={`${item.kind}:${item.id}`} style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 12, background: 'var(--surface-subtle)', display: 'grid', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 14 }}>{repNames[item.repId]?.trim() || t('dash.unnamedRep')} · {item.doctorName}</strong>
            <span style={label}>{item.kind === 'debrief' ? t('shared.debrief') : t('shared.sim')} · {dashDate(item.practisedAt, lang, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
          </div>
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6 }}>{item.summary}</p>
          {item.priority && <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6 }}><strong>{t('shared.focus')}</strong> <span style={{ color: 'var(--ink-dim)' }}>{item.priority}</span></p>}
          {item.nextStep && <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6 }}><strong>{item.kind === 'debrief' ? t('shared.nextStep') : t('shared.success')}</strong> <span style={{ color: 'var(--ink-dim)' }}>{item.nextStep}</span></p>}
        </article>
      ))}
    </div>
  )
}
