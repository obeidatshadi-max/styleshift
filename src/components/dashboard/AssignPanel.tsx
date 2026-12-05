'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { OBJECTION_CATEGORIES } from '@/lib/social-style'
import type { ManagerAssignmentView } from '@/lib/assignments'
import type { AssignmentRepStatus } from '@/types/game'
import { useLang } from '@/lib/i18n'
import { DASH_AR, dashFormat, useDashT } from '@/lib/i18n-dashboard'

// Dashboard-side labels (the dashboard is English; reps see localized names in-game).
const CATEGORY_LABEL: Record<string, string> = {
  evidence: 'Evidence / data', price: 'Price / cost', safety: 'Safety / side effects',
  time: 'Time / too busy', competitor: 'Competitor', logistics: 'Stock / delivery',
  trust: 'Trust / relationship',
}
const LEVEL_LABEL: Record<string, string> = {
  '1': 'Level 1 · Style Scan', '2': 'Level 2 · Crisis Mode',
  '3': 'Level 3 · Drive Decoder', '4': 'Level 4 · The Boardroom',
}

const arCategory = (key: string) => (DASH_AR as Record<string, string>)[`assign.cat.${key}`] ?? key
const arLevel = (key: string) => {
  const title = (DASH_AR as Record<string, string>)[`level.${key}`]
  return title ? dashFormat(DASH_AR['assign.level'], { n: key, title }) : dashFormat(DASH_AR['assign.levelOnly'], { n: key })
}

export function describeTarget(targetType: string, targetKey: string, lang: 'en' | 'ar' = 'en'): string {
  if (lang === 'ar') {
    return targetType === 'category' ? dashFormat(DASH_AR['assign.catDrills'], { label: arCategory(targetKey) }) : arLevel(targetKey)
  }
  return targetType === 'category'
    ? `${CATEGORY_LABEL[targetKey] ?? targetKey} objection drills`
    : LEVEL_LABEL[targetKey] ?? `Level ${targetKey}`
}

export interface AssignPrefill { target_type: 'category' | 'level'; target_key: string; rep_id: string }

interface Props {
  current: ManagerAssignmentView | null
  reps: { id: string; name: string | null }[]
  /** Set by a parent (e.g. the coaching queue's "suggest" action) to open the
      form pre-targeted — a new object reference each time re-applies it, even
      re-suggesting the same rep. */
  prefill?: AssignPrefill | null
}

function DescribeReply({ reply }: { reply: NonNullable<AssignmentRepStatus['reply']> }) {
  const t = useDashT()
  if (reply.kind === 'note') {
    return (
      <div style={{ fontSize: 12.5, color: 'var(--ink-dim)', lineHeight: 1.4, borderInlineStart: '2px solid var(--cyan)', paddingInlineStart: 8 }}>
        &ldquo;{reply.note_text}&rdquo;
      </div>
    )
  }
  const s = reply.session
  const source = t(`assign.src.${reply.kind}`)
  return (
    <div style={{ fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.04em', color: 'var(--ink-dim)' }}>
      {t('assign.shared', { source })}
      {s && ` · ${t('assign.talk', { n: Math.round(s.talk_ratio * 100) })} · ${t('assign.questions', { n: Math.round(s.question_ratio * 100) })}${s.active_listening_score != null ? ` · ${t('assign.listening', { n: s.active_listening_score })}` : ''}`}
    </div>
  )
}

export default function AssignPanel({ current, reps, prefill }: Props) {
  const router = useRouter()
  const t = useDashT()
  const { lang } = useLang()
  const label = (type: 'category' | 'level', key: string) =>
    lang === 'ar' ? (type === 'category' ? arCategory(key) : arLevel(key)) : type === 'category' ? CATEGORY_LABEL[key] : LEVEL_LABEL[key]
  const [open, setOpen] = useState(false)
  const [targetType, setTargetType] = useState<'category' | 'level'>('category')
  const [targetKey, setTargetKey] = useState<string>('price')
  const [selected, setSelected] = useState<string[]>(reps.map(r => r.id))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!prefill) return
    setOpen(true)
    setTargetType(prefill.target_type)
    setTargetKey(prefill.target_key)
    setSelected([prefill.rep_id])
  }, [prefill])

  const overdue = current ? current.assignment.due_date < new Date().toISOString().slice(0, 10) : false
  const doneCount = current?.reps.filter(r => r.completed_at).length ?? 0

  async function create() {
    if (selected.length === 0) return
    setSaving(true); setError(false)
    const res = await fetch('/api/assignments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        target_type: targetType,
        target_key: targetKey,
        rep_ids: selected.length === reps.length ? null : selected,
      }),
    }).catch(() => null)
    setSaving(false)
    if (!res?.ok) { setError(true); return }
    setOpen(false)
    router.refresh()
  }

  const chip = (active: boolean): React.CSSProperties => ({
    cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.05em',
    border: `1px solid ${active ? 'var(--cyan)' : 'var(--line)'}`, borderRadius: 18,
    padding: '6px 12px', color: active ? 'var(--cyan)' : 'var(--ink-dim)',
    background: active ? 'rgba(56,214,255,.1)' : 'transparent', touchAction: 'manipulation',
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

      {/* Active assignment status */}
      {current ? (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700 }}>{describeTarget(current.assignment.target_type, current.assignment.target_key, lang)}</div>
              <div style={{ fontFamily: 'var(--mono)', fontSize: 11, color: overdue ? 'var(--red)' : 'var(--ink-dim)', marginTop: 2 }}>
                {overdue ? t('assign.overdue', { date: current.assignment.due_date }) : t('assign.due', { date: current.assignment.due_date })}
              </div>
            </div>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 13, color: doneCount === current.reps.length ? 'var(--green)' : 'var(--amber)' }}>
              {t('assign.done', { done: doneCount, total: current.reps.length })}
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {current.reps.map(r => (
              <div key={r.rep_id} style={{ padding: '8px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface-subtle)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ fontSize: 13 }}>{r.name ?? t('dash.rep')}</span>
                  <span style={{ fontFamily: 'var(--mono)', fontSize: 12, color: r.completed_at ? 'var(--green)' : 'var(--ink-dim)' }}>
                    {r.completed_at ? t('assign.repDone') : t('assign.repPending')}
                  </span>
                </div>
                {r.reply && <div style={{ marginTop: 6 }}><DescribeReply reply={r.reply} /></div>}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div style={{ color: 'var(--ink-dim)', fontSize: 12.5, lineHeight: 1.5 }}>
          {t('assign.none')}
        </div>
      )}

      {/* Create form */}
      {open ? (
        <div style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 14, background: 'var(--surface-subtle)', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button style={chip(targetType === 'category')} onClick={() => { setTargetType('category'); setTargetKey('price') }}>{t('assign.typeDrills')}</button>
            <button style={chip(targetType === 'level')} onClick={() => { setTargetType('level'); setTargetKey('2') }}>{t('assign.typeLevel')}</button>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {targetType === 'category'
              ? OBJECTION_CATEGORIES.map(c => (
                  <button key={c} style={chip(targetKey === c)} onClick={() => setTargetKey(c)}>{label('category', c)}</button>
                ))
              : (['1', '2', '3', '4'] as const).map(l => (
                  <button key={l} style={chip(targetKey === l)} onClick={() => setTargetKey(l)}>{label('level', l)}</button>
                ))}
          </div>
          <div>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '.2em', textTransform: 'uppercase', color: 'var(--ink-dim)', marginBottom: 8 }}>{t('assign.who')}</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {reps.map(r => {
                const on = selected.includes(r.id)
                return (
                  <button key={r.id} style={chip(on)}
                    onClick={() => setSelected(s => on ? s.filter(id => id !== r.id) : [...s, r.id])}>
                    {on ? '✓ ' : ''}{r.name ?? t('dash.rep')}
                  </button>
                )
              })}
            </div>
          </div>
          {error && <div style={{ color: 'var(--red)', fontSize: 12 }}>{t('assign.error')}</div>}
          <div style={{ display: 'flex', gap: 10 }}>
            <button onClick={create} disabled={saving || selected.length === 0}
              style={{ flex: 1, cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', border: '1px solid var(--cyan)', background: 'var(--cyan)', color: 'var(--on-accent)', borderRadius: 10, padding: '11px 14px', fontWeight: 700, opacity: saving || selected.length === 0 ? .5 : 1 }}>
              {saving ? t('assign.saving') : t('assign.submit')}
            </button>
            <button onClick={() => setOpen(false)}
              style={{ cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', border: '1px solid var(--line)', background: 'none', color: 'var(--ink-dim)', borderRadius: 10, padding: '11px 14px' }}>
              {t('assign.cancel')}
            </button>
          </div>
        </div>
      ) : (
        <button onClick={() => setOpen(true)}
          style={{ cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', border: '1px solid var(--cyan)', color: 'var(--cyan)', background: 'var(--accent-soft)', borderRadius: 10, padding: '12px 16px', touchAction: 'manipulation' }}>
          {current ? t('assign.new') : t('assign.create')}
        </button>
      )}
    </div>
  )
}
