import { createAdminClient } from '@/lib/supabase-admin'
import { checkRateLimit, clientIp } from '@/lib/rate-limit'
import { MAX_OBJECTION_AUDIO_BYTES as MAX_AUDIO_BYTES, audioExtension, boardKey, ownerHash } from '@/lib/objection-board'
import { OFF, THINKING_AUDIO_BUCKET, UUID_RE, json, thinkingEnabled } from '@/lib/thinking-bank'

/**
 * Keeps the recording of an answer, only while this browser's CURRENT consent allows it
 * (thinking_participants.consent_audio, checked here on the server, not taken from the page).
 * Private bucket thinking-audio, path "<contribution id>.<ext>"; the trainer plays it through a
 * short-lived signed URL. One clip per answer; only the browser that wrote the answer can attach it.
 */

const MAX_BODY_BYTES = MAX_AUDIO_BYTES + 64 * 1024
const AUDIO_TYPE_RE = /^(audio\/[\w.+-]+|video\/(webm|mp4))(;.*)?$/

export async function POST(request: Request) {
  if (!thinkingEnabled()) return OFF()
  const key = boardKey(request)
  const owner = ownerHash(request)
  if (!key || !owner) return json({ error: 'Bad request' }, 400)
  const length = Number(request.headers.get('content-length'))
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) return json({ error: 'Recording too long.' }, 413)
  if (!(await checkRateLimit('thinking-audio-ip', clientIp(request), 150, 600)) ||
      !(await checkRateLimit('thinking-audio-key', key, 40, 600)))
    return json({ error: 'Too many recordings. Wait a few minutes.' }, 429)

  const form = await request.formData().catch(() => null)
  const id = form?.get('id')
  const audio = form?.get('audio')
  if (typeof id !== 'string' || !UUID_RE.test(id)) return json({ error: 'Bad request' }, 400)
  if (!audio || !(audio instanceof Blob) || audio.size === 0) return json({ error: 'No recording received.' }, 400)
  if (audio.size > MAX_AUDIO_BYTES) return json({ error: 'Recording too long.' }, 413)
  if (!AUDIO_TYPE_RE.test(audio.type)) return json({ error: 'Not an audio recording.' }, 415)

  const admin = createAdminClient()
  const { data: who } = await admin.from('thinking_participants').select('consent_audio').eq('owner_hash', owner)
  if (!(who?.[0] as { consent_audio?: boolean } | undefined)?.consent_audio)
    return json({ error: 'The recording is kept only if you agree.' }, 403)
  const { data: rows, error: findError } = await admin.from('thinking_contributions').select('id, audio_path, skipped').eq('id', id).eq('owner_hash', owner)
  if (findError) return json({ error: 'Could not save the recording.' }, 500)
  const row = rows?.[0] as { audio_path: string; skipped: boolean } | undefined
  if (!row || row.skipped) return json({ error: 'Not found' }, 404)
  if (row.audio_path) return json({ ok: true, duplicate: true })

  const path = `${id}.${audioExtension(audio.type)}`
  const { error: uploadError } = await admin.storage.from(THINKING_AUDIO_BUCKET)
    .upload(path, audio, { contentType: audio.type || 'audio/webm', upsert: false })
  if (uploadError) return json({ error: 'Could not save the recording.' }, 500)
  const { data: linked, error: updateError } = await admin.from('thinking_contributions')
    .update({ audio_path: path }).eq('id', id).eq('owner_hash', owner).select('id')
  // No row: the answer was deleted while the clip was uploading, so the clip goes too.
  if (updateError || !linked?.length) {
    await admin.storage.from(THINKING_AUDIO_BUCKET).remove([path])
    return json({ error: 'Could not save the recording.' }, 500)
  }
  // Consent withdrawn while the clip was uploading: it must not stay.
  const { data: still } = await admin.from('thinking_participants').select('consent_audio').eq('owner_hash', owner)
  if (!(still?.[0] as { consent_audio?: boolean } | undefined)?.consent_audio) {
    await admin.storage.from(THINKING_AUDIO_BUCKET).remove([path])
    await admin.from('thinking_contributions').update({ audio_path: '' }).eq('id', id)
    return json({ error: 'The recording is kept only if you agree.' }, 403)
  }
  return json({ ok: true })
}
