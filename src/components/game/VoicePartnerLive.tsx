// src/components/game/VoicePartnerLive.tsx
'use client'
import { useEffect, useRef, useState } from 'react'
import PracticeReport from './PracticeReport'
import { useT, useLang } from '@/lib/i18n'
import { useGameData } from '@/lib/i18n-game'
import { CLEAR_STEPS, type ClearStep } from '@/lib/voice-partner-core'
import type { Doctor } from '@/types/game'
import { useVoiceLive } from '@/hooks/useVoiceLive'
import {
  LIVE_DIFFICULTY_LEVELS, DEFAULT_LIVE_DIFFICULTY,
  type LiveDifficulty, type LiveTranscriptTurn,
} from '@/lib/voice-live-core'

export type LivePracticeOutcome = 'won' | 'escalated' | 'unscored' | 'interrupted'

interface Props {
  doctor: Doctor
  onDone: (outcome: LivePracticeOutcome, meta: { turns: number; openingCrisis: string }) => void
  /** The rep starts another call without leaving: the finished call still needs logging. */
  onAgain?: (outcome: LivePracticeOutcome, meta: { turns: number; openingCrisis: string }) => void
}

const primaryBtn: React.CSSProperties = { width: '100%', cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 'max(12px, var(--voice-min-font, 0px))', letterSpacing: 'normal', textTransform: 'none', border: '1px solid var(--cyan)', color: 'var(--on-accent)', background: 'var(--cyan)', borderRadius: 10, padding: '12px 18px', boxShadow: 'var(--glow-cyan)', touchAction: 'manipulation' }
const ghostBtn: React.CSSProperties = { cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 'max(12px, var(--voice-min-font, 0px))', letterSpacing: 'normal', textTransform: 'none', border: '1px solid var(--cyan)', color: 'var(--cyan)', background: 'transparent', borderRadius: 10, padding: '12px 18px', touchAction: 'manipulation' }
const difficultyChip = (active: boolean): React.CSSProperties => ({
  cursor: 'pointer', textAlign: 'start', fontFamily: 'var(--sans)', fontSize: 'max(12.5px, var(--voice-min-font, 0px))', lineHeight: 1.4, borderRadius: 10, padding: '9px 12px',
  border: `1px solid ${active ? 'var(--cyan)' : 'var(--line)'}`, color: active ? 'var(--cyan)' : 'var(--ink-dim)',
  background: active ? 'rgba(56,214,255,.1)' : 'transparent', touchAction: 'manipulation', width: '100%',
})

// About 40 seconds in all, 7 reads: the agent reports after hanging up and the judge takes a few
// seconds. Few reads, because they share the hourly 'result' allowance (60) with report reads.
// The rep waits on a blank screen only for the first group; after it they get feedback on what
// was said while the second group keeps looking for the stored result.
const FIRST_WAITS_MS = [3000, 3000, 4000]
const LATER_WAITS_MS = [5000, 6000, 8000, 10000]

type StoredResult = 'won' | 'escalated' | 'pending' | 'unavailable'

/** The outcome the server stored for this call; 'pending' if none arrived in these waits. */
async function waitForStoredResult(sessionId: string, waits: number[], signal: AbortSignal): Promise<StoredResult> {
  for (const wait of waits) {
    await new Promise(resolve => setTimeout(resolve, wait))
    if (signal.aborted) return 'unavailable'
    const res = await fetch('/api/voice-partner/session-result', {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal, body: JSON.stringify({ sessionId }),
    }).catch(() => null)
    if (res?.ok) {
      const outcome = (await res.json().catch(() => null) as { outcome?: unknown } | null)?.outcome
      return outcome === 'won' || outcome === 'escalated' ? outcome : 'unavailable'
    }
    if (res?.status !== 404) return 'unavailable' // only "not judged yet" is worth waiting for
  }
  return 'pending'
}

interface LiveResult {
  outcome: LivePracticeOutcome
  meta: ReturnType<typeof transcriptMeta>
  sessionId?: string
  /** 'checking': feedback is on screen while we still look for the stored result. */
  saved?: boolean | 'checking'
  clearSteps?: ClearStep[]
}

/** What the parent needs to log a visit for this call, derived from whatever
 * transcript the call actually produced. Used by both the normal end-of-call
 * path and the error screen — an errored call that already had real content
 * must not be reported as `turns: 0`. */
function transcriptMeta(transcript: LiveTranscriptTurn[]): { turns: number; openingCrisis: string } {
  return {
    turns: transcript.filter(entry => entry.role === 'rep').length,
    openingCrisis: transcript.find(entry => entry.role === 'doctor')?.text ?? '',
  }
}

export default function VoicePartnerLive({ doctor, onDone, onAgain }: Props) {
  const t = useT()
  const { lang } = useLang()
  const { STYLES } = useGameData()
  const { state, errorKind, transcript, activity, muted, toggleMute, connect, disconnect, sessionId: callSessionId } = useVoiceLive(doctor.id, lang)
  const [consentChecked, setConsentChecked] = useState(false)
  const [consented, setConsented] = useState(false)
  const [difficulty, setDifficulty] = useState<LiveDifficulty>(DEFAULT_LIVE_DIFFICULTY)
  const [scoring, setScoring] = useState(false)
  const [result, setResult] = useState<LiveResult | null>(null)
  const finishing = useRef(false)
  const scoringRequest = useRef<AbortController | null>(null)
  useEffect(() => () => scoringRequest.current?.abort(), [])
  const [slowConnect, setSlowConnect] = useState(false)
  useEffect(() => {
    if (state !== 'connecting') return
    setSlowConnect(false)
    const timer = setTimeout(() => setSlowConnect(true), 5000)
    return () => clearTimeout(timer)
  }, [state])
  const [elapsed, setElapsed] = useState(0)
  const logRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (state !== 'live') return
    const began = Date.now()
    setElapsed(0)
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - began) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [state])
  useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight }, [transcript])

  const finishCall = async () => {
    if (finishing.current) return
    finishing.current = true
    setScoring(true)
    const captured = await disconnect()
    const meta = transcriptMeta(captured)
    if (meta.turns === 0) {
      setResult({ outcome: 'unscored', meta }); setScoring(false); return
    }
    const controller = new AbortController()
    scoringRequest.current = controller
    const timeout = setTimeout(() => controller.abort(), 90000)
    // Left the screen or started another call: a late answer must not touch it.
    const current = () => scoringRequest.current === controller
    const isStored = (r: StoredResult): r is 'won' | 'escalated' => r === 'won' || r === 'escalated'
    // Keep the steps already on screen, unless the stored verdict disagrees with the feedback they came from.
    const showStored = (outcome: 'won' | 'escalated', feedback?: Pick<LiveResult, 'outcome' | 'clearSteps'> | null) =>
      setResult({ outcome, meta, sessionId: callSessionId!, saved: true, clearSteps: feedback?.outcome === outcome ? feedback.clearSteps : undefined })
    try {
      // The voice agent reports what it heard when the call ends, and the server stores the
      // judge's result under this call's id. That stored result always wins.
      const first = callSessionId ? await waitForStoredResult(callSessionId, FIRST_WAITS_MS, controller.signal) : 'unavailable'
      if (!current()) return
      if (isStored(first)) { showStored(first); return }
      const later = first === 'pending' ? waitForStoredResult(callSessionId!, LATER_WAITS_MS, controller.signal) : null
      // Meanwhile score the transcript shown on screen, as feedback only. It is never saved.
      const feedback = await judgeOnScreen(captured, controller.signal)
      if (!current()) return
      if (feedback) { setResult({ ...feedback, meta, saved: later ? 'checking' : false }); setScoring(false) }
      const stored = later ? await later : 'unavailable'
      if (!current()) return
      if (isStored(stored)) showStored(stored, feedback)
      else setResult(feedback ? { ...feedback, meta, saved: false } : { outcome: 'unscored', meta })
    } finally { clearTimeout(timeout); if (current()) setScoring(false) }
  }

  async function judgeOnScreen(captured: LiveTranscriptTurn[], signal: AbortSignal): Promise<Pick<LiveResult, 'outcome' | 'clearSteps'> | null> {
    try {
      const res = await fetch('/api/voice-partner/live-judge', {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal,
        body: JSON.stringify({ doctorId: doctor.id, difficulty, lang, transcript: captured }),
      })
      const data = res.ok ? await res.json() : null
      if (!data || data.scored === false || !['won', 'escalated'].includes(data.outcome)) return null
      return { outcome: data.outcome, clearSteps: Array.isArray(data.clearSteps) ? data.clearSteps : undefined }
    } catch { return null }
  }

  /** Another call with the same doctor and level; consent for this visit already stands. */
  function callAgain(outcome: LivePracticeOutcome, meta: LiveResult['meta']) {
    onAgain?.(outcome, meta)
    scoringRequest.current?.abort()
    scoringRequest.current = null
    finishing.current = false
    setResult(null); setScoring(false); setElapsed(0)
    void connect(difficulty)
  }

  // The call ended from the other side after the rep had spoken: score what was said.
  useEffect(() => { if (state === 'dropped') void finishCall() })

  if (!consented) {
    return (
      <div className="voice-practice" style={{ position: 'relative', zIndex: 1, maxWidth: 560, margin: '0 auto', padding: 14 }}>
        <div style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 16, padding: 16, boxShadow: 'var(--shadow)' }}>
          <div style={{ fontFamily: 'var(--mono)', fontSize: 'max(11px, var(--voice-min-font, 0px))', letterSpacing: 'normal', textTransform: 'none', color: 'var(--cyan)', marginBottom: 10 }}>{t('voiceLive.consentTitle')}</div>
          <p style={{ color: 'var(--ink-dim)', fontSize: 'max(14px, var(--voice-min-font, 0px))', lineHeight: 1.6, marginBottom: 16 }}>{t('voiceLive.consentBody')}</p>
          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 'max(13.5px, var(--voice-min-font, 0px))', lineHeight: 1.5, marginBottom: 18, cursor: 'pointer' }}>
            <input type="checkbox" checked={consentChecked} onChange={e => setConsentChecked(e.target.checked)} style={{ marginTop: 3, accentColor: 'var(--cyan)' }} />
            {t('voiceLive.consentCheckbox')}
          </label>
          <div style={{ marginBottom: 18 }}>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 'max(10px, var(--voice-min-font, 0px))', letterSpacing: 'normal', textTransform: 'none', color: 'var(--ink-dim)', marginBottom: 8 }}>{t('voiceLive.difficultyTitle')}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {LIVE_DIFFICULTY_LEVELS.map(level => (
                <button key={level} onClick={() => setDifficulty(level)} style={difficultyChip(difficulty === level)}>
                  {t(`voice.difficulty.${level}`)}
                </button>
              ))}
            </div>
          </div>
          <button style={{ ...primaryBtn, opacity: consentChecked ? 1 : 0.5, cursor: consentChecked ? 'pointer' : 'not-allowed' }}
            disabled={!consentChecked} onClick={() => { setConsented(true); void connect(difficulty) }}>
            {t('voiceLive.consentAgree')}
          </button>
          <button style={{ ...ghostBtn, width: '100%', marginTop: 10 }} onClick={() => onDone('unscored', { turns: 0, openingCrisis: '' })}>
            {t('voiceLive.consentCancel')}
          </button>
        </div>
      </div>
    )
  }

  if (state === 'notconfigured') {
    return (
      <div className="voice-practice" style={{ position: 'relative', zIndex: 1, maxWidth: 560, margin: '0 auto', padding: 14 }}>
        <div style={{ display: 'inline-block', fontFamily: 'var(--mono)', fontSize: 'max(10px, var(--voice-min-font, 0px))', letterSpacing: 'normal', textTransform: 'none', color: 'var(--purple)', border: '1px solid var(--purple)', borderRadius: 20, padding: '4px 11px', marginBottom: 14, background: 'rgba(176,108,255,.08)' }}>{t('voiceLive.premium')}</div>
        <div style={{ fontSize: 'max(14.5px, var(--voice-min-font, 0px))', lineHeight: 1.6, color: 'var(--ink)', marginBottom: 10 }}>{t('voiceLive.teaser', { name: doctor.name })}</div>
        <div style={{ fontSize: 'max(13px, var(--voice-min-font, 0px))', lineHeight: 1.6, color: 'var(--ink-dim)', marginBottom: 14 }}>{t('voiceLive.notConfigured')}</div>
        <button onClick={() => onDone('unscored', { turns: 0, openingCrisis: '' })} style={ghostBtn}>{t('voiceLive.back')}</button>
      </div>
    )
  }

  const screen: React.CSSProperties = { position: 'relative', zIndex: 1, maxWidth: 560, margin: '0 auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 14 }
  const panel: React.CSSProperties = { background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 16, padding: 16, boxShadow: 'var(--shadow)', lineHeight: 1.6 }

  if (result) {
    const steps = result.clearSteps
    const next = steps && CLEAR_STEPS.find(step => !steps.includes(step))
    return <div className="voice-practice" style={screen}>
      <div style={panel}>
        <h2 style={{ marginTop: 0 }}>{t(`practice.outcome.${result.outcome}`)}</h2>
        {result.outcome === 'unscored' && <p role="status">{t(result.meta.turns ? 'practice.unscored' : 'practice.noTurns')}</p>}
        {steps && <ul style={{ listStyle: 'none', padding: 0, margin: '10px 0' }}>
          {CLEAR_STEPS.map(step => <li key={step} style={{ marginBottom: 6 }}>{steps.includes(step) ? '✓' : '—'} {t(`voice.clear.${step}`)}</li>)}
        </ul>}
        {next && <div style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          <strong>{t('voiceLive.nextFocus')}</strong>
          <p style={{ margin: '4px 0 0' }}>{t(`voiceLive.next.${next}`)}</p>
        </div>}
        {result.saved === 'checking' && <p role="status" style={{ color: 'var(--ink-dim)' }}>{t('voiceLive.checkingSave')}</p>}
        {result.saved === false && <p role="alert" style={{ color: 'var(--ink-dim)' }}>{t('practice.unsaved')}</p>}
      </div>
      {result.sessionId && <PracticeReport sessionId={result.sessionId} />}
      <button style={primaryBtn} onClick={() => callAgain(result.outcome, result.meta)}>{t('voiceLive.callAgain')}</button>
      <button style={{ ...ghostBtn, width: '100%' }} onClick={() => onDone(result.outcome, result.meta)}>{t('practice.finish')}</button>
    </div>
  }
  if (scoring) return <div className="voice-practice" style={screen}>
    <div style={panel}><p role="status" style={{ margin: 0 }}>{t('voiceLive.scoring')}</p></div>
  </div>
  if (state === 'error') return <div className="voice-practice" style={screen}>
    <div style={panel}>
      <p role="alert" style={{ marginTop: 0 }}>{errorKind === 'mic' ? t('voiceLive.errorMic') : t('voiceLive.errorNetwork')}</p>
      <p style={{ marginBottom: 0 }}>{t('practice.interrupted')}</p>
    </div>
    <button style={primaryBtn} onClick={() => callAgain('interrupted', transcriptMeta(transcript))}>{t('sim.retry')}</button>
    <button onClick={() => onDone('interrupted', transcriptMeta(transcript))} style={{ ...ghostBtn, width: '100%' }}>{t('practice.finish')}</button>
  </div>
  const time = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`
  const style = doctor.style ? STYLES[doctor.style] : null
  const talking = state === 'live' && !muted && (activity === 'speaking' || activity === 'youSpeaking')
  return <div className="voice-practice" style={screen}>
    <div style={panel}>
      <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
        <div aria-hidden="true" className={talking ? 'voice-live-talking' : undefined} style={{ width: 56, height: 56, flexShrink: 0, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, border: `2px solid ${activity === 'youSpeaking' && talking ? 'var(--green)' : 'var(--cyan)'}`, color: 'var(--cyan)' }}>{style?.icon ?? '●'}</div>
        <div>
          <h2 style={{ margin: 0 }}>{doctor.name}</h2>
          <p role="status" aria-live="polite" style={{ margin: 0 }}>{t(state === 'connecting' ? (slowConnect ? 'voiceLive.connectingLong' : 'voiceLive.connecting') : muted ? 'practice.muted' : `practice.${activity}`)}</p>
          {state === 'live' && <p style={{ margin: 0, color: 'var(--ink-dim)' }}>{t('practice.elapsed', { time })}</p>}
        </div>
      </div>
      {state === 'connecting' && doctor.style && <div style={{ borderTop: '1px solid var(--line)', marginTop: 14, paddingTop: 14 }}>
        <strong>{t('voiceLive.waitTip')}</strong>
        <ul style={{ margin: '6px 0 0', paddingInlineStart: 20 }}>{[1, 2, 3].map(i => <li key={i}>{t(`prep.cheat.${doctor.style}.do${i}`)}</li>)}</ul>
      </div>}
    </div>
    {state === 'live' && <>
      <div style={panel}>
        <h3 style={{ marginTop: 0 }}>{t('practice.transcript')}</h3>
        <div ref={logRef} role="log" aria-live="polite" style={{ maxHeight: 320, overflowY: 'auto', lineHeight: 1.6 }}>
          {!transcript.length && <p>{t('practice.transcriptHint')}</p>}
          {transcript.map((turn, index) => <p key={index} dir="auto"><strong>{t(turn.role === 'rep' ? 'sim.you' : 'sim.doctor')}: </strong>{turn.text}</p>)}
        </div>
      </div>
      <button style={{ ...ghostBtn, width: '100%' }} onClick={toggleMute} aria-pressed={muted}>{t(muted ? 'practice.unmute' : 'practice.mute')}</button>
      <button style={primaryBtn} onClick={() => void finishCall()}>{t('voiceLive.endCall')}</button>
    </>}
    {state === 'connecting' && <button style={{ ...ghostBtn, width: '100%' }} onClick={() => { void disconnect(); onDone('unscored', { turns: 0, openingCrisis: '' }) }}>{t('practice.cancel')}</button>}
  </div>
}
