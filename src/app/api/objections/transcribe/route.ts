import { NextResponse } from 'next/server'
import { checkRateLimit, clientIp } from '@/lib/rate-limit'

/**
 * Speech to text for the Iraqi Objection Bank (public/objections.html). The page has no
 * StyleShift account, so this stands apart from /api/transcribe: it needs the browser's
 * board key and is rate limited per connection and per key. The audio goes to Whisper
 * and is not stored anywhere; only the text comes back, for the rep to check and save.
 * Off (503) unless TRANSCRIPTION_ENABLED=true and OPENAI_API_KEY are set.
 */

// The page stops recording at 60 seconds (well under 1 MB of Opus audio).
const MAX_AUDIO_BYTES = 2 * 1024 * 1024
// Multipart wrapping around the clip is small; anything bigger is refused before the body is read.
const MAX_BODY_BYTES = MAX_AUDIO_BYTES + 64 * 1024
// The board key is made by the browser, so a script could use a new key every time.
// This site-wide cap bounds the worst-case Whisper bill (about 1 minute of audio each).
const DAILY_CAP = 1500
// One connection (say a workshop room) may use at most this share of the daily cap.
const DAILY_CAP_PER_IP = 400
const KEY_RE = /^[A-Za-z0-9-]{32,64}$/
// Steers Whisper toward Iraqi dialect and pharma words a rep hears in the field.
const IRAQI_PROMPT = 'دكتور، شنو، ليش، هسه، أكو، ماكو، هواية، الدوا، الايتم، الشركة، غالي، دراسة، مرضى، يكتب.'

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

/** Whisper reads the format from the file name, so name it after the recorder's type. */
function fileName(type: string): string {
  if (type.includes('mp4') || type.includes('aac') || type.includes('m4a')) return 'objection.mp4'
  if (type.includes('ogg')) return 'objection.ogg'
  if (type.includes('wav')) return 'objection.wav'
  return 'objection.webm'
}

export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY
  if (process.env.TRANSCRIPTION_ENABLED !== 'true' || !apiKey) return json({ error: 'Voice is not available.' }, 503)

  const key = request.headers.get('x-board-key') ?? ''
  if (!KEY_RE.test(key)) return json({ error: 'Bad request' }, 400)

  // Refuse a declared oversized body before reading it. A body sent without a length (streamed)
  // is still bounded by the hosting platform's request limit and the audio.size check below.
  const length = Number(request.headers.get('content-length'))
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) return json({ error: 'Recording too long. Keep it under a minute.' }, 413)

  // A workshop room shares one connection, so the per-connection limit allows a full room;
  // the per-browser limit stops one phone from running up the bill; the daily cap bounds the rest.
  if (!(await checkRateLimit('objections-voice-ip', clientIp(request), 100, 600)) ||
      !(await checkRateLimit('objections-voice-key', key, 20, 600)))
    return json({ error: 'Too many recordings. Wait a few minutes.' }, 429)
  const form = await request.formData().catch(() => null)
  const audio = form?.get('audio')
  if (!audio || !(audio instanceof Blob) || audio.size === 0) return json({ error: 'No recording received.' }, 400)
  if (audio.size > MAX_AUDIO_BYTES) return json({ error: 'Recording too long. Keep it under a minute.' }, 413)

  // Daily limits count only real clips, so junk requests cannot use them up.
  if (!(await checkRateLimit('objections-voice-ip-day', clientIp(request), DAILY_CAP_PER_IP, 86400)) ||
      !(await checkRateLimit('objections-voice-day', 'all', DAILY_CAP, 86400)))
    return json({ error: 'Voice is busy today. Please type the objection.' }, 429)

  const upstream = new FormData()
  upstream.append('file', audio, fileName(audio.type))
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
  return json({ text: text.slice(0, 500) })
}
