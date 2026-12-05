import { NextResponse } from 'next/server'
import { getAuthUser } from '@/lib/auth-user'
import { createClient } from '@/lib/supabase-server'
import { checkVoiceRateLimit } from '@/lib/voice-rate-limits'
import { isLiveDifficulty, type LiveDifficulty } from '@/lib/voice-live-core'
import type { Doctor } from '@/types/game'
import { voiceVocabulary } from '@/lib/ihia/server'
import { signBotToken } from '@/lib/voice-partner-bot-token'

const AGENT_NAME = process.env.PIPECAT_AGENT_NAME ?? 'styleshift-voice-partner'
// The agent ends a call at 10 minutes and reports its transcript afterwards, so the token
// it reports with must outlive the call.
const REPORT_TOKEN_TTL_MS = 20 * 60 * 1000
// Where the agent posts its report. A fixed setting, never the request's Host header: a spoofed
// host would send the rep's own bot token to a server of their choice, and with it they could
// report a forged transcript. APP_BASE_URL overrides; URL is the site address Netlify provides.
function reportOrigin(): string {
  return new URL(process.env.APP_BASE_URL || process.env.URL || 'https://style-shift.netlify.app').origin
}

export async function POST(req: Request) {
  const publicKey = process.env.PIPECAT_CLOUD_PUBLIC_KEY
  if (process.env.AI_VOICE_PARTNER_LIVE_ENABLED !== 'true' || !publicKey) {
    return NextResponse.json({ error: 'pipecat_not_configured' }, { status: 503 })
  }
  const supabase = await createClient()
  const user = await getAuthUser(supabase)
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  // Same shared bucket/params as every other voice-partner route (open, turn,
  // session-result, live-judge). This one starts a real, billed Pipecat Cloud
  // agent plus a Daily room, so it was the most expensive route in the family
  // to leave unlimited.
  if (!(await checkVoiceRateLimit('start', user.id)))
    return NextResponse.json({ error: 'rate_limited' }, { status: 429 })

  const body = await req.json().catch(() => ({})) as { doctorId?: string; lang?: 'ar' | 'en'; difficulty?: LiveDifficulty; provider?: 'gemini' | 'openai' }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({ error: 'invalid_body' }, { status: 400 })
  if (body.provider !== undefined && body.provider !== 'gemini' && body.provider !== 'openai') return NextResponse.json({ error: 'invalid_provider' }, { status: 400 })
  // Shared with the client picker and live-judge (see LIVE_DIFFICULTY_LEVELS)
  // so the UI can't offer a level this route rejects.
  if (body.difficulty !== undefined && !isLiveDifficulty(body.difficulty)) return NextResponse.json({ error: 'invalid_difficulty' }, { status: 400 })
  if (body.lang !== undefined && body.lang !== 'ar' && body.lang !== 'en') return NextResponse.json({ error: 'invalid_language' }, { status: 400 })
  if (typeof body.doctorId !== 'string' || !body.doctorId) return NextResponse.json({ error: 'doctor_required' }, { status: 400 })
  const { data: doctor } = await supabase.from('doctors').select('*').eq('id', body.doctorId).eq('rep_id', user.id).single()
  if (!doctor) return NextResponse.json({ error: 'doctor_not_found' }, { status: 404 })
  const d = doctor as Doctor
  const ihiaContext = await voiceVocabulary(supabase)
  // The session id is minted here, not in the browser. The agent reports the call's transcript
  // with a token signed for this rep, doctor and session (see /api/voice-partner/live-transcript);
  // that report is the only way a live call's result is stored.
  const sessionId = crypto.randomUUID()
  const reportSecret = process.env.VOICE_PARTNER_BOT_TOKEN_SECRET
  const report = reportSecret ? {
    sessionId, callbackBaseUrl: reportOrigin(),
    botToken: signBotToken({ userId: user.id, doctorId: body.doctorId, sessionId }, reportSecret, REPORT_TOKEN_TTL_MS),
  } : null
  const sessionBody = { ...(report ? { report } : {}), ...(ihiaContext ? { ihiaContext } : {}), ...(body.provider ? { provider: body.provider } : {}), lang: body.lang === 'en' ? 'en' : 'ar', difficulty: body.difficulty ?? 'realistic', doctor: {
    name: d.name, specialty: d.specialty, style: d.style ?? 'analytical', key_phrases: d.key_phrases,
    objections: d.objections, objection_notes: d.objection_notes, hidden_concern: d.hidden_concern,
    product_context: d.product_context, meeting_stage: d.meeting_stage,
  }}
  const url = 'https://api.pipecat.daily.co/v1/public/' + encodeURIComponent(AGENT_NAME) + '/start'
  const res = await fetch(url, { method: 'POST', headers: { authorization: 'Bearer ' + publicKey, 'content-type': 'application/json' },
    signal: AbortSignal.timeout(30_000), body: JSON.stringify({ transport: 'daily', createDailyRoom: true, body: sessionBody }) }).catch(() => null)
  if (!res) return NextResponse.json({ error: 'pipecat_unreachable' }, { status: 502 })
  const data = await res.json().catch(() => ({})) as { dailyRoom?: unknown; dailyToken?: unknown }
  if (!res.ok) return NextResponse.json({ error: 'pipecat_start_failed' }, { status: 502 })
  // Only the room credentials go back to the browser: never the start body, which holds the bot token.
  return NextResponse.json({ dailyRoom: data.dailyRoom, dailyToken: data.dailyToken, agentName: AGENT_NAME, sessionId })
}
