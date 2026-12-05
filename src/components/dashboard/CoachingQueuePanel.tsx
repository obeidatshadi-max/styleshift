'use client'
import type { CoachingQueueEntry, CoachingFlag } from '@/lib/coaching-queue'

import { useLang } from '@/lib/i18n'
import { DASH_AR, useDashT } from '@/lib/i18n-dashboard'

/** The suggestion's label in the app language. The English label comes from the server; the
 * Arabic one is rebuilt from the same objection type and CLEAR step. */
function focusLabel(entry: CoachingQueueEntry, lang: 'en' | 'ar'): string {
  const f = entry.recommendedFocus
  if (!f) return ''
  if (lang !== 'ar') return f.label
  return `تدرّب على اعتراضات «${DASH_AR[`obj.${f.objectionType}`]}» مع التركيز على خطوة «${DASH_AR[`step.${f.focusStep}`]}»`
}

const FLAG_COLOR: Record<CoachingFlag, string> = {
  low_accuracy: 'var(--red)', inactive: 'var(--amber)',
  assignment_overdue: 'var(--red)', no_voice_practice: 'var(--purple)',
}

interface Props {
  queue: CoachingQueueEntry[]
  onSuggest: (entry: CoachingQueueEntry) => void
}

export default function CoachingQueuePanel({ queue, onSuggest }: Props) {
  const t = useDashT()
  const { lang } = useLang()
  if (queue.length === 0) {
    return (
      <div style={{ color: 'var(--ink-dim)', fontSize: 12.5, lineHeight: 1.5 }}>
        {t('queue.empty')}
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {queue.map(entry => (
        <div key={entry.rep_id} style={{ border: '1px solid var(--line)', borderRadius: 10, padding: '10px 12px', background: 'var(--surface-subtle)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13.5, fontWeight: 700 }}>{entry.name ?? t('dash.rep')}</span>
            <button onClick={() => onSuggest(entry)}
              style={{ cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 10.5, letterSpacing: '.08em', textTransform: 'uppercase', border: '1px solid var(--cyan)', color: 'var(--cyan)', background: 'var(--accent-soft)', borderRadius: 8, padding: '6px 11px', touchAction: 'manipulation' }}>
              {t('queue.suggest', { n: entry.suggestedLevel })}
            </button>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {entry.flags.map(flag => (
              <span key={flag} style={{ fontFamily: 'var(--mono)', fontSize: 9.5, letterSpacing: '.04em', textTransform: 'uppercase', color: FLAG_COLOR[flag], border: `1px solid ${FLAG_COLOR[flag]}`, borderRadius: 12, padding: '2px 8px' }}>
                {t(`queue.flag.${flag}`)}
              </span>
            ))}
          </div>
          {entry.recommendedFocus && (
            // Phase 6: a specific trigger-targeted suggestion from that
            // rep's top Mastermind Coach insight, alongside the generic
            // "Suggest Level" button above — informational only, not wired
            // to createAssignment (see mastermind-coach.ts's Experiment
            // decision note: the two objection taxonomies stay unmerged).
            <div style={{ fontSize: 11.5, color: 'var(--ink-dim)', marginTop: 8 }}>
              {t('queue.specifically', { label: focusLabel(entry, lang) })}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
