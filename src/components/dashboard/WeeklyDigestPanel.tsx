'use client'
import { useState } from 'react'
import type { WeeklyDigest } from '@/lib/weekly-digest'
import type { MastermindInsight } from '@/lib/mastermind-coach'
import { localizeInsight } from '@/lib/mastermind-localize'
import { useLang } from '@/lib/i18n'
import { useDashT } from '@/lib/i18n-dashboard'

const stat: React.CSSProperties = { border: '1px solid var(--line)', borderRadius: 12, padding: 12, background: 'var(--surface-subtle)', textAlign: 'center' }
const statLabel: React.CSSProperties = { fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '.15em', textTransform: 'uppercase', color: 'var(--ink-dim)' }

interface Props {
  digest: WeeklyDigest
  companyName?: string
  /** English focus label -> the insight it came from, used to show the label in Arabic. */
  focusInsights?: Record<string, MastermindInsight>
}

/** The team's week in one glance, with a plain-text summary a manager can paste into WhatsApp or email. */
export default function WeeklyDigestPanel({ digest, companyName = '', focusInsights = {} }: Props) {
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle')
  const t = useDashT()
  const { lang } = useLang()
  const ar = lang === 'ar'
  const delta = digest.practiceThisWeek - digest.practiceLastWeek
  const signed = `${delta > 0 ? '+' : ''}${delta}`
  const quiet = digest.quietReps.map(n => (ar && n === 'Unnamed rep' ? t('dash.unnamedRep') : n))
  const focusLabel = digest.topFocus
    ? (ar && focusInsights[digest.topFocus.label] ? localizeInsight(focusInsights[digest.topFocus.label], 'ar').experiment.label : digest.topFocus.label)
    : ''

  // English keeps the summary built on the server; Arabic rebuilds the same lines from the same numbers.
  const summary = !ar ? digest.summary : [
    t('digest.sum.title', { company: companyName }),
    t('digest.sum.practice', { n: digest.practiceThisWeek, change: delta === 0 ? t('digest.sum.same') : t('digest.sum.vs', { delta: signed }) }),
    t('digest.sum.active', { active: digest.activeReps, total: digest.totalReps }),
    ...(digest.sharedThisWeek ? [t('digest.sum.shared', { n: digest.sharedThisWeek })] : []),
    ...(quiet.length ? [t('digest.sum.quiet', { names: quiet.join('، ') })] : []),
    ...(digest.topFocus ? [t('digest.sum.focus', { label: focusLabel, n: digest.topFocus.count })] : []),
  ].join('\n')

  async function copy() {
    try { await navigator.clipboard.writeText(summary); setCopied('done') } catch { setCopied('failed') }
  }

  const label = { ...statLabel, letterSpacing: ar ? 'normal' : statLabel.letterSpacing }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12 }}>
        <div style={stat}>
          <div style={label}>{t('digest.sessions')}</div>
          <div style={{ fontFamily: 'var(--mono)', fontSize: 26, fontWeight: 700, margin: '6px 0 2px', color: 'var(--cyan)' }}>{digest.practiceThisWeek}</div>
          <div style={{ fontSize: 12, color: delta < 0 ? 'var(--red)' : 'var(--ink-dim)' }}>{delta === 0 ? t('digest.same') : t('digest.delta', { delta: signed })}</div>
        </div>
        <div style={stat}>
          <div style={label}>{t('digest.active')}</div>
          <div style={{ fontFamily: 'var(--mono)', fontSize: 26, fontWeight: 700, margin: '6px 0 2px', color: digest.activeReps === digest.totalReps && digest.totalReps > 0 ? 'var(--green)' : 'var(--amber)' }}>{digest.activeReps}/{digest.totalReps}</div>
          <div style={{ fontSize: 12, color: 'var(--ink-dim)' }}>{t('digest.activeHint')}</div>
        </div>
      </div>
      {quiet.length > 0 && <div style={{ fontSize: 13, lineHeight: 1.6 }}><strong>{t('digest.quiet')}</strong> <span style={{ color: 'var(--ink-dim)' }}>{quiet.join(ar ? '، ' : ', ')}</span></div>}
      {digest.topFocus && <div style={{ fontSize: 13, lineHeight: 1.6 }}><strong>{t('digest.focus')}</strong> <span style={{ color: 'var(--ink-dim)' }}>{t('digest.focusCount', { label: focusLabel, n: digest.topFocus.count })}</span></div>}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <button onClick={() => void copy()} style={{ cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: ar ? 'normal' : '.12em', textTransform: 'uppercase', border: '1px solid var(--cyan)', color: 'var(--cyan)', background: 'transparent', borderRadius: 10, padding: '9px 14px' }}>{t('digest.copy')}</button>
        {copied === 'done' && <span role="status" style={{ fontSize: 12.5, color: 'var(--green)' }}>{t('digest.copied')}</span>}
        {copied === 'failed' && <span role="alert" style={{ fontSize: 12.5, color: 'var(--red)' }}>{t('digest.copyFailed')}</span>}
      </div>
      {copied === 'failed' && <pre style={{ margin: 0, fontSize: 12, whiteSpace: 'pre-wrap', color: 'var(--ink-dim)' }}>{summary}</pre>}
      <div style={{ fontSize: 11.5, color: 'var(--ink-dim)', lineHeight: 1.5 }}>{t('digest.note')}</div>
    </div>
  )
}
