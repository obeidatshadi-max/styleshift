'use client'
import { useEffect, useRef, useState } from 'react'
import { useT, useLang } from '@/lib/i18n'
import { useGameData } from '@/lib/i18n-game'
import type { Doctor, StyleKey } from '@/types/game'
import { useTextSimulation, type HcpStart } from '@/hooks/useTextSimulation'
import PracticeReport from './PracticeReport'
import type { SessionReport } from '@/schemas/report'

export const fs = (px: number) => `max(${px}px, var(--voice-min-font, 0px))`
export const card: React.CSSProperties = { background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 16, padding: 16, boxShadow: 'var(--shadow)' }
export const primaryBtn: React.CSSProperties = { width: '100%', cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: fs(12), letterSpacing: 'normal', textTransform: 'none', border: '1px solid var(--cyan)', color: 'var(--on-accent)', background: 'var(--cyan)', borderRadius: 10, padding: '12px 18px', boxShadow: 'var(--glow-cyan)', touchAction: 'manipulation' }
export const ghostBtn: React.CSSProperties = { cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: fs(12), letterSpacing: 'normal', textTransform: 'none', border: '1px solid var(--cyan)', color: 'var(--cyan)', background: 'transparent', borderRadius: 10, padding: '12px 18px', touchAction: 'manipulation' }
export const sectionLabel: React.CSSProperties = { fontFamily: 'var(--mono)', fontSize: fs(11), letterSpacing: 'normal', textTransform: 'none', color: 'var(--cyan)', marginBottom: 10 }
export const smallLabel: React.CSSProperties = { fontFamily: 'var(--mono)', fontSize: fs(10), letterSpacing: 'normal', textTransform: 'none', color: 'var(--ink-dim)', marginBottom: 4 }
export const bodyText: React.CSSProperties = { fontSize: fs(13.5), lineHeight: 1.55, color: 'var(--ink)' }

interface Props {
  doctor: Doctor
  /** When set, the server runs this saved scenario instead of the doctor row. */
  scenarioId?: string
  /** Start a simulation targeted at the rep's recommended challenge. */
  challenge?: boolean
  /** Start from a doctor's recorded history ("Practice my doctor"). */
  hcp?: HcpStart
  initialPracticeFocus?: string
  /** "Pick for me" practice: keep the doctor's style secret so the rep reads it from the conversation. */
  hideStyle?: boolean
  onDone: () => void
}

const COLOR: Record<string, string> = { driver: 'var(--purple)', expressive: 'var(--green)', amiable: 'var(--pink)', analytical: 'var(--cyan)' }

const shell = (children: React.ReactNode) => (
  <div className="voice-practice" style={{ position: 'relative', zIndex: 1, maxWidth: 560, margin: '0 auto', padding: 14 }}>{children}</div>
)

/** Behaviours that helped, from the scores that are ready before the written report: something real to
 * read during the 30-60 s it takes. */
function WhatHelped({ report }: { report: SessionReport | null }) {
  const t = useT()
  const helped = [...new Set(Object.values(report?.observationsByCompetency ?? {}).flat()
    .filter(o => o.direction === 'positive').map(o => o.behavior))]
    .map(b => ({ b, label: t(`sim.beh.${b}`) })).filter(({ b, label }) => label !== `sim.beh.${b}`).slice(0, 3)
  if (!helped.length) return null
  return <div style={card}>
    <div style={sectionLabel}>{t('sim.wait.helped')}</div>
    {helped.map(({ b, label }) => <div key={b} style={{ ...bodyText, marginBottom: 4 }}><span aria-hidden="true" style={{ color: 'var(--green)' }}>✓ </span>{label}</div>)}
  </div>
}

/** Text role-play against the AI Doctor, then the multi-agent report. The
 * conversation and analysis are driven server-side by the orchestrator; this
 * component only collects input and shows results. */
export default function TextSimulation({ doctor, scenarioId, challenge, hcp, onDone, initialPracticeFocus = '', hideStyle = false }: Props) {
  const t = useT()
  const { lang } = useLang()
  const { STYLES, STYLE_ORDER } = useGameData()
  const { phase, errorKind, messages, report: scored, sessionId, start, send, end } = useTextSimulation(doctor.id, lang, scenarioId, challenge, hcp)
  const [draft, setDraft] = useState('')
  const [practiceFocus, setPracticeFocus] = useState(initialPracticeFocus)
  const [guess, setGuess] = useState<StyleKey | null>(null)
  const secret = hideStyle && !guess // once guessed and revealed, a retry shows the style
  const startedRef = useRef(false)
  const logRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (startedRef.current) return // React strict mode double-invokes effects
    startedRef.current = true
    void start(undefined, initialPracticeFocus)
  }, [start, initialPracticeFocus])

  useEffect(() => {
    // scrollTop, not scrollTo(): works on the older phones this app targets.
    const el = logRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, phase])

  function retryFullSession(focus = '') {
    setPracticeFocus(focus)
    setDraft('')
    void start(undefined, focus)
  }

  async function submit() {
    const text = draft
    if (!text.trim() || phase !== 'live') return
    setDraft('')
    const ok = await send(text)
    if (!ok) setDraft(text) // a failed send costs the rep nothing they typed
  }

  if (phase === 'report') {
    return shell(
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={card}>
          <div style={sectionLabel}>{t('sim.report.title')}</div>
        </div>
        {hideStyle && doctor.style && <div style={card}>
          <div style={sectionLabel}>{t('sim.guess.title')}</div>
          {guess
            ? <div role="status">
              <p style={{ ...bodyText, fontWeight: 700 }}>{t(guess === doctor.style ? 'sim.guess.right' : 'sim.guess.wrong', { guess: STYLES[guess].name, style: STYLES[doctor.style].name })}</p>
              <p style={bodyText}>{STYLES[doctor.style].blurb}</p>
            </div>
            : <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {STYLE_ORDER.map(k => <button key={k} onClick={() => setGuess(k)} style={{ ...ghostBtn, borderColor: COLOR[k], color: COLOR[k] }}><span aria-hidden="true">{STYLES[k].icon} </span>{STYLES[k].name}</button>)}
            </div>}
        </div>}
        {sessionId && <PracticeReport key={sessionId} sessionId={sessionId} sessionType="ai_doctor_text" waiting={<WhatHelped report={scored} />}>
          {report => <button onClick={() => retryFullSession(report.coachingPriority.practiceExercise.slice(0, 1200))} style={primaryBtn}>{t('practice.focusRetry')}</button>}
        </PracticeReport>}
        <button onClick={() => retryFullSession()} style={ghostBtn}>{t('practice.newSession')}</button>
        <button onClick={onDone} style={{ ...ghostBtn, width: '100%' }}>{t('sim.back')}</button>
      </div>,
    )
  }

  if (phase === 'idle' || phase === 'starting' || phase === 'ending') {
    return shell(
      <div style={card} role="status" aria-live="polite">
        <div style={{ fontFamily: 'var(--mono)', fontSize: fs(12.5), color: 'var(--ink-dim)' }}>
          {phase === 'ending' ? t('sim.ending') : t('sim.starting')}
        </div>
        <button onClick={onDone} style={{ ...ghostBtn, marginTop: 16 }}>{t('sim.back')}</button>
      </div>,
    )
  }

  if (phase === 'error') {
    return shell(
      <div style={card}>
        <div role="alert" style={{ ...bodyText, marginBottom: 14 }}>{t(`sim.error.${errorKind ?? 'generic'}`)}</div>
        <button onClick={() => void start(undefined, practiceFocus)} style={primaryBtn}>{t('sim.retry')}</button>
        <button onClick={onDone} style={{ ...ghostBtn, width: '100%', marginTop: 10 }}>{t('sim.back')}</button>
      </div>,
    )
  }

  const speaker = (role: 'doctor' | 'rep') => (role === 'doctor' ? t('sim.doctor') : t('sim.you'))
  const style = secret ? null : doctor.style
  const s = style ? STYLES[style] : null
  const c = style ? COLOR[style] : 'var(--ink-dim)'
  const busy = phase === 'sending'
  // Only after a clear move, and only for the latest reply: a hint to read the doctor, not a running score.
  const mood = busy ? undefined : messages[messages.length - 1]?.mood
  const inputDisabled = busy || phase === 'end_error'
  const repTurns = messages.filter(m => m.role === 'rep').length

  return shell(
    <div style={card}>
      <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 14 }}>
        {secret && <div aria-hidden="true" style={{ width: 46, height: 46, flexShrink: 0, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, border: '2px dashed var(--ink-dim)', color: 'var(--ink-dim)' }}>?</div>}
        {s && <div style={{ width: 46, height: 46, flexShrink: 0, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, border: `2px solid ${c}`, boxShadow: 'none', color: c }}>{s.icon}</div>}
        <div>
          <div style={{ fontSize: 16, fontWeight: 700 }}>{doctor.name}</div>
          <div style={{ fontFamily: 'var(--mono)', fontSize: fs(11), letterSpacing: 'normal', color: 'var(--ink-dim)' }}>{repTurns === 1 ? t('sim.repTurnsOne') : t('sim.repTurns', { n: repTurns })}</div>
        </div>
      </div>

      <p style={{ ...bodyText, color: 'var(--ink-dim)', marginBottom: 14 }}>{t('sim.frame')}</p>
      {secret && <p style={{ ...bodyText, color: 'var(--ink-dim)', marginBottom: 14 }}>{t('sim.guessStyle')}</p>}
      {practiceFocus && <div style={{ border: '1px solid var(--cyan)', borderRadius: 10, padding: 12, marginBottom: 14 }}><strong>{t('practice.focus')}</strong><p style={bodyText}>{practiceFocus}</p></div>}
      <div ref={logRef} role="log" aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14, maxHeight: 340, overflowY: 'auto' }}>
        {messages.map((m, i) => (
          <div key={i} dir="auto" aria-label={`${speaker(m.role)}: ${m.text}`} style={{
            alignSelf: m.role === 'doctor' ? 'flex-start' : 'flex-end', maxWidth: '85%', borderRadius: 12, padding: '9px 12px',
            fontSize: fs(13.5), lineHeight: 1.5,
            background: m.role === 'doctor' ? 'var(--surface-subtle)' : 'rgba(62,224,143,.1)',
            border: `1px solid ${m.role === 'doctor' ? 'var(--line)' : 'var(--green)'}`,
          }}>
            <span aria-hidden="true" style={{ display: 'block', fontFamily: 'var(--mono)', fontSize: fs(9.5), letterSpacing: 'normal', textTransform: 'none', color: 'var(--ink-dim)', marginBottom: 2 }}>{speaker(m.role)}</span>
            {m.text}
          </div>
        ))}
        {(mood === 'more_open' || mood === 'more_guarded') && <div style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 6, fontSize: fs(12), color: 'var(--ink-dim)' }}>
          <span aria-hidden="true" style={{ width: 8, height: 8, flexShrink: 0, borderRadius: '50%', background: mood === 'more_open' ? 'var(--green)' : 'var(--amber)' }} />
          {t(`sim.mood.${mood}`)}
        </div>}
        {busy && <div style={{ alignSelf: 'flex-start', fontFamily: 'var(--mono)', fontSize: fs(11.5), color: 'var(--ink-dim)' }}>{t('sim.sending')}</div>}
      </div>

      {errorKind && <div role="alert" style={{ ...bodyText, color: 'var(--red)', marginBottom: 10 }}>{t(`sim.error.${errorKind}`)}</div>}

      <label htmlFor="sim-input" style={{ ...smallLabel, display: 'block' }}>{t('sim.inputLabel')}</label>
      <textarea
        id="sim-input" dir="auto" rows={3} value={draft} disabled={inputDisabled} maxLength={2000}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit() } }}
        placeholder={t('sim.inputPlaceholder')}
        style={{ width: '100%', background: 'var(--surface-subtle)', border: '1px solid var(--line)', borderRadius: 10, padding: '11px 13px', color: 'var(--ink)', fontFamily: 'var(--sans)', fontSize: fs(14), outline: 'none', resize: 'vertical', marginBottom: 10 }}
      />
      <button onClick={() => void submit()} disabled={inputDisabled || !draft.trim()} style={{ ...primaryBtn, opacity: inputDisabled || !draft.trim() ? 0.6 : 1 }}>{t('sim.send')}</button>
      <button onClick={() => void end()} disabled={busy} style={{ ...ghostBtn, width: '100%', marginTop: 10, opacity: busy ? 0.6 : 1 }}>{t('sim.end')}</button>
      <button onClick={onDone} style={{ ...ghostBtn, width: '100%', marginTop: 10, borderColor: 'var(--line)', color: 'var(--ink-dim)' }}>{t('sim.back')}</button>
    </div>,
  )
}
