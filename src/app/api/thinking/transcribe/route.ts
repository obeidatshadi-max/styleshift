import { checkRateLimit, clientIp } from '@/lib/rate-limit'
import { createAdminClient } from '@/lib/supabase-admin'
import { MAX_OBJECTION_AUDIO_BYTES as MAX_AUDIO_BYTES, audioExtension, boardKey, ownerHash } from '@/lib/objection-board'
import { OFF, json, thinkingEnabled } from '@/lib/thinking-bank'

/**
 * Speech to text for the Smart Questions bank (public/thinking.html), the same pipeline as
 * /api/objections/transcribe with its own limits. The clip goes to OpenAI (whisper-1) and is not
 * stored or logged here; only the text comes back, for the rep to check and correct.
 * Off unless THINKING_BANK_ENABLED, TRANSCRIPTION_ENABLED=true and OPENAI_API_KEY are set (503: the page then offers typing).
 */

const MAX_BODY_BYTES = MAX_AUDIO_BYTES + 64 * 1024
const DAILY_CAP = 1500
const DAILY_CAP_PER_IP = 400
// Steers Whisper toward Iraqi dialect and the English terms reps mix in.
const IRAQI_PROMPT = 'دكتور، شلون، شنو، ليش، هسه، أكو، ماكو، هواية، حضرتك، إذا تسمحلي، الـStudy، الـPatient، الـFeedback، الـCase، efficacy، safety، compliance، side effects، dose، guidelines.'

export async function POST(request: Request) {
  if (!thinkingEnabled()) return OFF()
  const apiKey = process.env.OPENAI_API_KEY
  if (process.env.TRANSCRIPTION_ENABLED !== 'true' || !apiKey) return json({ error: 'Voice is not available.' }, 503)
  const key = boardKey(request)
  const owner = ownerHash(request)
  if (!key || !owner) return json({ error: 'Bad request' }, 400)

  const length = Number(request.headers.get('content-length'))
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) return json({ error: 'Recording too long. Keep it under a minute.' }, 413)
  if (!(await checkRateLimit('thinking-voice-ip', clientIp(request), 150, 600)) ||
      !(await checkRateLimit('thinking-voice-key', key, 40, 600)))
    return json({ error: 'Too many recordings. Wait a few minutes.' }, 429)
  const form = await request.formData().catch(() => null)
  const audio = form?.get('audio')
  if (!audio || !(audio instanceof Blob) || audio.size === 0) return json({ error: 'No recording received.' }, 400)
  if (audio.size > MAX_AUDIO_BYTES) return json({ error: 'Recording too long. Keep it under a minute.' }, 413)
  if (!(await checkRateLimit('thinking-voice-ip-day', clientIp(request), DAILY_CAP_PER_IP, 86400)) ||
      !(await checkRateLimit('thinking-voice-day', 'all', DAILY_CAP, 86400)))
    return json({ error: 'Voice is busy today. Please type your answer.' }, 429)

  // Current consent, checked here: no clip goes to the provider from a browser that has not agreed.
  const { data: who } = await createAdminClient().from('thinking_participants').select('consent_text_at').eq('owner_hash', owner)
  if (!(who?.[0] as { consent_text_at?: string | null } | undefined)?.consent_text_at)
    return json({ error: 'Agree first.' }, 403)

  const upstream = new FormData()
  upstream.append('file', audio, `answer.${audioExtension(audio.type)}`)
  upstream.append('model', 'whisper-1')
  upstream.append('language', 'ar')
  upstream.append('prompt', IRAQI_PROMPT)
  let res: Response
  try {
    res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST', headers: { authorization: `Bearer ${apiKey}` }, body: upstream,
    })
  } catch {
    return json({ error: 'Could not turn the recording into text. Try again or type it.' }, 502)
  }
  if (!res.ok) return json({ error: 'Could not turn the recording into text. Try again or type it.' }, 502)
  const data = (await res.json().catch(() => null)) as { text?: string } | null
  const text = data?.text?.trim() ?? ''
  if (!text) return json({ error: 'No speech heard. Try again closer to the phone.' }, 422)
  return json({ text: text.slice(0, 1000) })
}
