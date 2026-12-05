import { NextResponse } from 'next/server'
import { sessionState, recordResolvedSession } from '@/lib/voice-partner-session-store'
import { createClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { authenticateVoicePartnerRequest } from '@/lib/voice-partner-auth'
import { buildHistoryContext } from '@/lib/doctor-context'
import {
  SYSTEM, TURN_CAP, buildJudgePrompt, parseJudgeResponse, resolveTurn, isObjectionType, transcribeAudio,
  applyStateDelta, isPhysicianState, isClearStep, isDifficulty, type VoicePartnerTurn, type ClearStep,
} from '@/lib/voice-partner-core'
import { checkVoiceRateLimit } from '@/lib/voice-rate-limits'
import { validateAudioUpload } from '@/lib/audio-upload'
import { analyzeVocalDelivery } from '@/lib/oruk'
import { transcribeWithDeepgram } from '@/lib/deepgram'
import type { Doctor, DoctorVisit } from '@/types/game'
import { voiceVocabulary } from '@/lib/ihia/server'

// A full conversation is at most TURN_CAP rep lines plus TURN_CAP doctor lines.
const MAX_HISTORY_ENTRIES = 2 * TURN_CAP
const MAX_TURN_CHARS = 2000

/** Validates the client-supplied conversation history. Returns null (→ 400) for
 * anything that isn't a bounded array of well-formed {role, text} turns. */
function parseHistory(raw: FormDataEntryValue | null): VoicePartnerTurn[] | null {
  if (typeof raw !== 'string') return null
  let parsed: unknown
  try { parsed = JSON.parse(raw) } catch { return null }
  if (!Array.isArray(parsed) || parsed.length > MAX_HISTORY_ENTRIES) return null
  const turns: VoicePartnerTurn[] = []
  for (const entry of parsed) {
    if (!entry || typeof entry !== 'object') return null
    const { role, text } = entry as Record<string, unknown>
    if (role !== 'doctor' && role !== 'rep') return null
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_TURN_CHARS) return null
    turns.push({ role, text })
  }
  return turns
}

/** The cumulative CLEAR steps the client has seen hit so far this session —
 * resent each turn the same way `history` is, so the server can gate the
 * hidden-concern reveal (1.5) without needing session state of its own. */
function parseClearStepsHit(raw: FormDataEntryValue | null): ClearStep[] | null {
  if (typeof raw !== 'string') return []
  let parsed: unknown
  try { parsed = JSON.parse(raw) } catch { return null }
  if (!Array.isArray(parsed)) return null
  return parsed.every(isClearStep) ? parsed : null
}

export async function POST(req: Request) {
  const anthropicKey = process.env.ANTHROPIC_API_KEY
  const openaiKey = process.env.OPENAI_API_KEY
  if (process.env.AI_VOICE_PARTNER_ENABLED !== 'true' || !anthropicKey || !openaiKey) {
    return NextResponse.json({ error: 'not_configured' }, { status: 503 })
  }

  const auth = await authenticateVoicePartnerRequest(req)
  if (!auth) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const user = { id: auth.userId }
  const supabase = auth.viaToken ? createAdminClient() : await createClient()

  // Shared bucket with open/turn/speak (see open/route.ts).
  if (!(await checkVoiceRateLimit('reply', user.id)))
    return NextResponse.json({ error: 'rate_limited' }, { status: 429 })

  const form = await req.formData().catch(() => null)
  if (!form) return NextResponse.json({ error: 'bad_request' }, { status: 400 })

  const doctorId = form.get('doctorId')
  const sessionId = form.get('sessionId')
  const lang = form.get('lang') === 'ar' ? 'ar' : 'en'
  const historyRaw = form.get('history')
  const repTextField = form.get('repText')
  const repTextInput = typeof repTextField === 'string' ? repTextField.trim() : ''
  if (typeof doctorId !== 'string' || !doctorId) return NextResponse.json({ error: 'bad_request' }, { status: 400 })
  if (typeof sessionId !== 'string' || !sessionId) return NextResponse.json({ error: 'bad_request' }, { status: 400 })

  let audio: Blob | null = null
  if (!repTextInput) {
    const audioCheck = validateAudioUpload(form.get('audio'))
    if (!audioCheck.ok) return NextResponse.json({ error: audioCheck.error }, { status: audioCheck.status })
    audio = audioCheck.blob
  }

  const repStartedAtRaw = form.get('repStartedAt')
  const repEndedAtRaw = form.get('repEndedAt')
  const repStartedAt = typeof repStartedAtRaw === 'string' && !Number.isNaN(Date.parse(repStartedAtRaw)) ? repStartedAtRaw : null
  const repEndedAt = typeof repEndedAtRaw === 'string' && !Number.isNaN(Date.parse(repEndedAtRaw)) ? repEndedAtRaw : null

  const difficultyRaw = form.get('difficulty')
  const objectionTypeRaw = form.get('objectionType')
  if (typeof objectionTypeRaw !== 'string' || !isObjectionType(objectionTypeRaw)) {
    return NextResponse.json({ error: 'bad_request' }, { status: 400 })
  }

  // The physician state is carried by the client turn to turn (this route is
  // stateless per-request, same pattern as `history`) — malformed state fails
  // loudly rather than silently reseeding, which would quietly reset the
  // doctor's trajectory mid-conversation.
  let state: unknown
  try { state = JSON.parse(String(form.get('state') ?? '')) } catch { state = null }
  if (!isPhysicianState(state)) return NextResponse.json({ error: 'bad_request' }, { status: 400 })

  const clearStepsHit = parseClearStepsHit(form.get('clearStepsHit'))
  if (clearStepsHit === null) return NextResponse.json({ error: 'bad_request' }, { status: 400 })

  // The client resends the whole conversation each turn, so `history` is
  // untrusted input that gets interpolated verbatim into the guardrailed judge
  // prompt as Doctor:/Rep: lines. Fail loudly on anything malformed rather than
  // silently falling back to [] — a well-behaved client never sends bad shapes,
  // and an empty fallback would mask the bug while resetting the turn count.
  const history = parseHistory(historyRaw)
  if (!history) return NextResponse.json({ error: 'bad_request' }, { status: 400 })

  // RLS ensures the rep can only read their own doctor.
  const { data: doctor } = await supabase.from('doctors').select('*')
    .eq('id', doctorId).eq('rep_id', user.id).single()
  if (!doctor) return NextResponse.json({ error: 'not_found' }, { status: 404 })
  const style = (doctor as Doctor).style
  if (!style) return NextResponse.json({ error: 'no_style' }, { status: 422 })

  const { data: visits } = await supabase
    .from('doctor_visits').select('*').eq('doctor_id', doctorId)
    .order('created_at', { ascending: false }).limit(5)
  const historyContext = buildHistoryContext((visits as DoctorVisit[]) ?? [])

  // Dialect-aware Deepgram Nova-3 (ar-IQ) trialed against generic Whisper
  // for the Arabic path only — gated on its own key so it's a straight A/B
  // comparison, not a silent fallback chain. English is untouched.
  // Typed text (repTextInput) skips transcription and vocal analysis.
  const [repText, vocalFeedback] = repTextInput || !audio
    ? [repTextInput || null, null]
    : await Promise.all([
        lang === 'ar' && process.env.DEEPGRAM_API_KEY
          ? transcribeWithDeepgram(audio, lang)
          : transcribeAudio(audio, openaiKey, lang),
        analyzeVocalDelivery(audio, lang),
      ])
  if (!repText) return NextResponse.json({ error: 'upstream' }, { status: 502 })

  // The session as the server stored it. A turn must belong to a session this server opened for
  // this rep and this doctor, and a resolved session takes no more turns. When the opening row is
  // missing (its insert is best-effort) practice continues, but no result is stored for it.
  const admin = createAdminClient()
  const stored = await sessionState(admin, sessionId, user.id)
  if (stored.started && stored.doctorId !== doctorId) return NextResponse.json({ error: 'session_mismatch' }, { status: 409 })
  if (stored.resolved || (stored.started && stored.count >= TURN_CAP)) return NextResponse.json({ error: 'session_resolved' }, { status: 409 })
  // Turn count comes from the server's rows when it has them, never from the resent history.
  const turnCount = (stored.started ? stored.count : history.filter(h => h.role === 'rep').length) + 1
  // Once the server has the session's rows, the judge reads the conversation, the doctor's state,
  // the CLEAR steps and the objection from them: an edited history or state sent by the browser
  // cannot change what is judged. Without stored rows nothing from this session is saved anyway.
  const judgedHistory = stored.started ? stored.history : history
  const judgedState = stored.started && stored.state ? stored.state : state
  const objectionType = stored.started && stored.objectionType ? stored.objectionType : objectionTypeRaw
  const clarifyUnlocked = (stored.started ? stored.clearSteps : clearStepsHit).includes('clarify')
  const ihiaContext = await voiceVocabulary(supabase)
  const prompt = buildJudgePrompt(
    doctor as Doctor, style, lang, historyContext, judgedHistory, repText, turnCount, objectionType, judgedState, clarifyUnlocked,
  )

  let res: Response
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': anthropicKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 400,
        system: ihiaContext ? `${SYSTEM}\n${ihiaContext}` : SYSTEM,
        messages: [{ role: 'user', content: prompt }],
      }),
    })
  } catch {
    return NextResponse.json({ error: 'upstream' }, { status: 502 })
  }
  if (!res.ok) return NextResponse.json({ error: 'upstream' }, { status: 502 })

  const data = await res.json().catch(() => null) as { content?: { text?: string }[] } | null
  const judged = parseJudgeResponse(data?.content?.[0]?.text ?? '')
  if (!judged) return NextResponse.json({ error: 'invalid' }, { status: 422 })

  const outcome = resolveTurn(turnCount, judged.personaState)
  const nextState = applyStateDelta(judgedState, judged.stateDelta)

  // Best-effort evidence store (see open/route.ts's insert for the same
  // rationale) — insert the rep's line and the doctor's reply as two rows,
  // never blocking the turn response on it.
  const baseIndex = stored.started ? stored.rowCount : history.length
  // Service role: reps have no insert right on conversation_turns (see voice-partner-session-store.ts).
  const { error: turnInsertError } = await admin.from('conversation_turns').insert([
    {
      session_id: sessionId, rep_id: user.id, doctor_id: doctorId, turn_index: baseIndex,
      role: 'rep', text: repText, objection_type: objectionType, clear_steps_hit: judged.clearSteps,
      trust: nextState.trust, skepticism: nextState.skepticism, engagement: nextState.engagement, time_pressure: nextState.timePressure,
      started_at: repStartedAt, ended_at: repEndedAt,
    },
    {
      session_id: sessionId, rep_id: user.id, doctor_id: doctorId, turn_index: baseIndex + 1,
      role: 'doctor', text: judged.doctorReply, objection_type: objectionType, clear_steps_hit: [],
      trust: nextState.trust, skepticism: nextState.skepticism, engagement: nextState.engagement, time_pressure: nextState.timePressure,
      started_at: null, ended_at: null, // patched by /api/voice-partner/turn-timing once TTS finishes playing
    },
  ])
  if (turnInsertError) console.warn('conversation_turns insert failed (turn):', turnInsertError.message)

  // The judge resolved the session: the server stores the result itself, so a loss is kept
  // whether or not the browser reports it. Turn count and CLEAR steps come from the rows the
  // server stored, not from the browser. Only a session this server opened for this rep counts.
  let saved: boolean | undefined
  if (outcome !== 'continue') {
    saved = stored.started && (await recordResolvedSession(admin, {
      id: sessionId, repId: user.id, doctorId, style: (doctor as Doctor).style, objectionType, outcome,
      clearSteps: [...stored.clearSteps, ...judged.clearSteps], turnCount,
      difficulty: isDifficulty(difficultyRaw) ? difficultyRaw : null,
    })) !== 'failed'
  }

  return NextResponse.json({
    repText, doctorText: judged.doctorReply, outcome, turnCount, clearSteps: judged.clearSteps, state: nextState, vocalFeedback,
    ...(saved !== undefined ? { saved } : {}),
  })
}
