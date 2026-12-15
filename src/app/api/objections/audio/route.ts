import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { checkRateLimit, clientIp } from '@/lib/rate-limit'
import {
  MAX_OBJECTION_AUDIO_BYTES, OBJECTION_AUDIO_BUCKET, OBJECTION_ID_RE, audioExtension, boardKey, ownerHash,
} from '@/lib/objection-board'

/**
 * Keeps the voice recording of an objection the rep just added, only when the rep ticked
 * "keep my recording" (consent=yes). The clip goes to the private objection-audio bucket
 * at "<objection id>.<ext>"; only the trainer can play it (signed URL from
 * /api/objections/trainer). One clip per entry, and only the browser that added the entry
 * can attach it.
 */

const MAX_BODY_BYTES = MAX_OBJECTION_AUDIO_BYTES + 64 * 1024

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(request: Request) {
  const key = boardKey(request)
  const owner = ownerHash(request)
  if (!key || !owner) return json({ error: 'Bad request' }, 400)

  const length = Number(request.headers.get('content-length'))
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) return json({ error: 'Recording too long.' }, 413)

  if (!(await checkRateLimit('objections-audio-ip', clientIp(request), 100, 600)) ||
      !(await checkRateLimit('objections-audio-key', key, 20, 600)))
    return json({ error: 'Too many recordings. Wait a few minutes.' }, 429)

  const form = await request.formData().catch(() => null)
  const id = form?.get('id')
  const audio = form?.get('audio')
  if (form?.get('consent') !== 'yes') return json({ error: 'The recording is kept only if you agree.' }, 400)
  if (typeof id !== 'string' || !OBJECTION_ID_RE.test(id)) return json({ error: 'Bad request' }, 400)
  if (!audio || !(audio instanceof Blob) || audio.size === 0) return json({ error: 'No recording received.' }, 400)
  if (audio.size > MAX_OBJECTION_AUDIO_BYTES) return json({ error: 'Recording too long.' }, 413)

  const admin = createAdminClient()
  const { data: rows, error: findError } = await admin
    .from('workshop_objections')
    .select('id, audio_path')
    .eq('id', id)
    .eq('owner_hash', owner)
  if (findError) return json({ error: 'Could not save the recording.' }, 500)
  const row = rows?.[0] as { id: string; audio_path: string } | undefined
  if (!row) return json({ error: 'Not found' }, 404)
  if (row.audio_path) return json({ error: 'This objection already has a recording.' }, 409)

  const path = `${id}.${audioExtension(audio.type)}`
  const { error: uploadError } = await admin.storage
    .from(OBJECTION_AUDIO_BUCKET)
    .upload(path, audio, { contentType: audio.type || 'audio/webm', upsert: false })
  if (uploadError) return json({ error: 'Could not save the recording.' }, 500)

  const { data: linked, error: updateError } = await admin
    .from('workshop_objections')
    .update({ audio_path: path, audio_consent_at: new Date().toISOString() })
    .eq('id', id)
    .eq('owner_hash', owner)
    .select('id')
  // No row: the rep deleted the entry while the clip was uploading, so the clip goes too.
  if (updateError || !linked?.length) {
    await admin.storage.from(OBJECTION_AUDIO_BUCKET).remove([path])
    return json({ error: 'Could not save the recording.' }, 500)
  }
  return json({ ok: true })
}
