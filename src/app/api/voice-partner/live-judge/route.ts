// src/app/api/voice-partner/live-judge/route.ts
import { getAuthUser } from '@/lib/auth-user'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase-server'
import { checkVoiceRateLimit } from '@/lib/voice-rate-limits'
import { shouldSkipJudge, isLiveDifficulty } from '@/lib/voice-live-core'
import { judgeLiveTranscript, parseLiveTranscript } from '@/lib/voice-live-judge'
import type { Doctor } from '@/types/game'

/**
 * Feedback only. The browser assembles this transcript itself, so nothing it sends here is
 * stored: no session result, no XP, no conversation_turns rows. A live call's result is
 * stored only when the voice agent reports its own transcript to /api/voice-partner/live-transcript
 * (28 Nov review, item 8). The browser uses this route when that report never arrives,
 * and tells the rep the session was not saved.
 */
export async function POST(req: Request) {
  const anthropicKey = process.env.ANTHROPIC_API_KEY
  if (process.env.AI_VOICE_PARTNER_LIVE_ENABLED !== 'true' || !anthropicKey) {
    return NextResponse.json({ error: 'not_configured' }, { status: 503 })
  }

  const supabase = await createClient()
  const user = await getAuthUser(supabase)
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  // Shared bucket with the rest of voice-partner traffic (see open/route.ts).
  if (!(await checkVoiceRateLimit('reply', user.id)))
    return NextResponse.json({ error: 'rate_limited' }, { status: 429 })

  const body = await req.json().catch(() => null) as { doctorId?: string; difficulty?: string; lang?: string; transcript?: unknown } | null
  if (!body || typeof body.doctorId !== 'string' || !body.doctorId) return NextResponse.json({ error: 'bad_request' }, { status: 400 })
  // The LIVE difficulty vocabulary (supportive/realistic/challenging), not
  // voice-partner-core's turn-based one — validating against the turn-based
  // set here would 400 exactly the level the Pipecat agent actually runs.
  if (body.difficulty !== undefined && !isLiveDifficulty(body.difficulty)) return NextResponse.json({ error: 'bad_request' }, { status: 400 })
  if (body.lang !== undefined && body.lang !== 'en' && body.lang !== 'ar') return NextResponse.json({ error: 'bad_request' }, { status: 400 })
  const transcript = parseLiveTranscript(body.transcript)
  if (!transcript) return NextResponse.json({ error: 'bad_request' }, { status: 400 })
  if (shouldSkipJudge(transcript)) return NextResponse.json({ error: 'empty_transcript' }, { status: 400 })

  // RLS ensures the rep can only read their own doctor.
  const { data: doctor } = await supabase.from('doctors').select('*').eq('id', body.doctorId).single()
  if (!doctor) return NextResponse.json({ error: 'not_found' }, { status: 404 })
  const style = (doctor as Doctor).style
  if (!style) return NextResponse.json({ error: 'no_style' }, { status: 422 })

  const turnCount = transcript.filter(t => t.role === 'rep').length
  // Judge in the rep's own language: a hardcoded 'en' gave an English judgement for an Arabic call.
  const lang: 'en' | 'ar' = body.lang === 'ar' ? 'ar' : 'en'
  const judged = await judgeLiveTranscript(doctor as Doctor, style, lang, transcript, anthropicKey)
  if (!judged) return NextResponse.json({ ok: true, scored: false, turnCount })
  return NextResponse.json({ ...judged, turnCount, saved: false })
}
