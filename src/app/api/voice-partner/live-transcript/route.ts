import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { authenticateVoicePartnerRequest } from '@/lib/voice-partner-auth'
import { recordResolvedSession, sessionState } from '@/lib/voice-partner-session-store'
import { checkVoiceRateLimit } from '@/lib/voice-rate-limits'
import { shouldSkipJudge, isLiveDifficulty, transcriptToConversationTurns } from '@/lib/voice-live-core'
import { judgeLiveTranscript, parseLiveTranscript } from '@/lib/voice-live-judge'
import type { Doctor } from '@/types/game'

/**
 * The live voice agent (pipecat-agent) reports the transcript it heard when the call ends.
 * Only a signed bot token is accepted, never a browser session: the rep, the doctor and the
 * session id come from the token, which /api/pipecat/session minted for this call. This is the
 * only route that stores a live call's result and awards its XP (28 Nov review, item 8).
 */
export async function POST(req: Request) {
  const anthropicKey = process.env.ANTHROPIC_API_KEY
  if (process.env.AI_VOICE_PARTNER_LIVE_ENABLED !== 'true' || !anthropicKey) {
    return NextResponse.json({ error: 'not_configured' }, { status: 503 })
  }
  // Only the bearer-token path counts: a signed-in browser must not reach this route.
  if (!req.headers.get('authorization')?.startsWith('Bearer ')) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const auth = await authenticateVoicePartnerRequest(req)
  if (!auth?.viaToken || !auth.claims) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const { userId, doctorId, sessionId } = auth.claims

  if (!(await checkVoiceRateLimit('reply', userId)))
    return NextResponse.json({ error: 'rate_limited' }, { status: 429 })

  const body = await req.json().catch(() => null) as { sessionId?: unknown; difficulty?: unknown; lang?: unknown; transcript?: unknown } | null
  if (!body || body.sessionId !== sessionId) return NextResponse.json({ error: 'bad_request' }, { status: 400 })
  if (body.difficulty !== undefined && !isLiveDifficulty(body.difficulty)) return NextResponse.json({ error: 'bad_request' }, { status: 400 })
  if (body.lang !== undefined && body.lang !== 'en' && body.lang !== 'ar') return NextResponse.json({ error: 'bad_request' }, { status: 400 })
  const transcript = parseLiveTranscript(body.transcript)
  if (!transcript) return NextResponse.json({ error: 'bad_request' }, { status: 400 })
  if (shouldSkipJudge(transcript)) return NextResponse.json({ ok: true, scored: false })

  // Service role: the bot has no browser session. The rep and doctor come from the token.
  const admin = createAdminClient()
  const { data: doctor } = await admin.from('doctors').select('*').eq('id', doctorId).eq('rep_id', userId).single()
  if (!doctor) return NextResponse.json({ error: 'not_found' }, { status: 404 })
  const style = (doctor as Doctor).style
  if (!style) return NextResponse.json({ error: 'no_style' }, { status: 422 })

  // One report per call: a replayed report (same token) must not add rows or a second result.
  const stored = await sessionState(admin, sessionId, userId)
  if (stored.started || stored.resolved) return NextResponse.json({ error: 'already_recorded' }, { status: 409 })

  const turnCount = transcript.filter(t => t.role === 'rep').length
  const lang: 'en' | 'ar' = body.lang === 'ar' ? 'ar' : 'en'
  const judged = await judgeLiveTranscript(doctor as Doctor, style, lang, transcript, anthropicKey)
  if (!judged) return NextResponse.json({ ok: true, scored: false, turnCount })

  const { error: turnInsertError } = await admin.from('conversation_turns').insert(
    transcriptToConversationTurns(transcript, { sessionId, repId: userId, doctorId, objectionType: judged.objectionType }),
  )
  if (turnInsertError) console.warn('conversation_turns insert failed (live-transcript):', turnInsertError.message)
  // Stores the judge's verdict (a loss too) and adds win XP; the first result for a session is kept.
  const saved = (await recordResolvedSession(admin, {
    id: sessionId, repId: userId, doctorId, style, objectionType: judged.objectionType, outcome: judged.outcome,
    clearSteps: judged.clearSteps, turnCount, difficulty: isLiveDifficulty(body.difficulty) ? body.difficulty : null,
  })) !== 'failed'
  return NextResponse.json({ ...judged, turnCount, sessionId, saved })
}
