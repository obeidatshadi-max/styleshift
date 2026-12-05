import { SYSTEM } from '@/lib/voice-partner-core'
import { buildLiveJudgePrompt, parseLiveJudgeResponse, type LiveTranscriptTurn } from '@/lib/voice-live-core'
import type { Doctor, StyleKey } from '@/types/game'

const MAX_TRANSCRIPT_ENTRIES = 200
const MAX_TURN_CHARS = 2000

/** A live-call transcript in the shape both live routes accept, or null when it is malformed. */
export function parseLiveTranscript(raw: unknown): LiveTranscriptTurn[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_TRANSCRIPT_ENTRIES) return null
  const turns: LiveTranscriptTurn[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') return null
    const { role, text } = entry as Record<string, unknown>
    if (role !== 'doctor' && role !== 'rep') return null
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_TURN_CHARS) return null
    turns.push({ role, text })
  }
  return turns
}

/** Scores a whole live call with the judge model. Null when the judge fails or answers malformed. */
export async function judgeLiveTranscript(
  doctor: Doctor, style: StyleKey, lang: 'en' | 'ar', transcript: LiveTranscriptTurn[], anthropicKey: string,
): Promise<ReturnType<typeof parseLiveJudgeResponse>> {
  const prompt = buildLiveJudgePrompt(doctor, style, lang, transcript)
  let res: Response
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': anthropicKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: 'claude-haiku-4-5-20251001', max_tokens: 400, system: SYSTEM, messages: [{ role: 'user', content: prompt }] }),
    })
  } catch { return null }
  if (!res.ok) return null
  const text = (await res.json().catch(() => null) as { content?: { text?: string }[] } | null)?.content?.[0]?.text ?? ''
  return parseLiveJudgeResponse(text)
}
