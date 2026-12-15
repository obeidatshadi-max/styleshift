import { NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase-admin'
import { checkRateLimit, clientIp } from '@/lib/rate-limit'
import { MAX_PRODUCT_LENGTH, OBJECTION_AUDIO_BUCKET, OBJECTION_KINDS, REAL_REASONS, cleanProduct } from '@/lib/objection-board'

/**
 * Trainer review for the Iraqi Objection Bank (public/objections-trainer.html).
 * Sees every entry from every browser, and approves or rejects it before it is used in
 * the app. Every request needs the X-Trainer-Key header to equal OBJECTIONS_TRAINER_KEY.
 * With no key configured the route answers 404, so it is off by default.
 * The browser owner hash is never returned.
 */

const STYLES = ['driver', 'expressive', 'amiable', 'analytical', 'unverified'] as const
const STATUSES = ['pending', 'approved', 'rejected'] as const
const COLUMNS =
  'id, product, style, kind, real_reason, outcome, text_ar, context, rebuttal, code_switch, realism, created_at, review_status, trainer_realism, trainer_note, reviewed_at, audio_path'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Everything a rep can edit while an entry waits for review. */
const REP_FIELDS = ['text_ar', 'product', 'style', 'kind', 'real_reason', 'context', 'rebuttal', 'outcome', 'code_switch'] as const
const LIMITS = { text_ar: 500, context: 120, trainer_note: 300 }
const MIN_KEY_LENGTH = 16
/** How long a trainer's play link to a recording works. */
const AUDIO_LINK_SECONDS = 600

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

const sameSecret = (given: string, expected: string) => {
  const a = Buffer.from(given), b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** null when the request may go on, otherwise the response to send. */
async function guard(request: Request): Promise<NextResponse | null> {
  const expected = process.env.OBJECTIONS_TRAINER_KEY ?? ''
  if (expected.length < MIN_KEY_LENGTH) return json({ error: 'Not found' }, 404)
  // Limits guessing; a trainer clicking through the board stays far below it.
  if (!(await checkRateLimit('objections-trainer', clientIp(request), 300, 600)))
    return json({ error: 'Too many requests. Wait a few minutes.' }, 429)
  if (!sameSecret(request.headers.get('x-trainer-key') ?? '', expected))
    return json({ error: 'Wrong trainer key.' }, 401)
  return null
}

export async function GET(request: Request) {
  const blocked = await guard(request)
  if (blocked) return blocked
  const { data, error } = await createAdminClient()
    .from('workshop_objections')
    .select(COLUMNS)
    .order('created_at', { ascending: false })
    .limit(2000)
  if (error) return json({ error: 'Could not load the entries.' }, 500)
  return json({ objections: data ?? [] })
}

export async function POST(request: Request) {
  const blocked = await guard(request)
  if (blocked) return blocked
  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return json({ error: 'Bad request' }, 400)
  }
  if (!body || typeof body !== 'object') return json({ error: 'Bad request' }, 400)
  if (typeof body.id !== 'string' || !UUID_RE.test(body.id)) return json({ error: 'Bad request' }, 400)
  if (body.action === 'audio') return audioLink(body.id)
  if (body.action !== 'review') return json({ error: 'Bad request' }, 400)

  const patch: Record<string, unknown> = {}
  if ('status' in body) {
    if (!STATUSES.includes(body.status as (typeof STATUSES)[number])) return json({ error: 'Unknown status.' }, 400)
    patch.review_status = body.status
  }
  if ('style' in body) {
    if (!STYLES.includes(body.style as (typeof STYLES)[number])) return json({ error: 'Pick a Social Style.' }, 400)
    patch.style = body.style
  }
  if ('kind' in body) {
    if (!OBJECTION_KINDS.includes(body.kind as (typeof OBJECTION_KINDS)[number])) return json({ error: 'Pick what the doctor said.' }, 400)
    patch.kind = body.kind
    // A real reason belongs only to an excuse (table check).
    if (body.kind !== 'excuse') patch.real_reason = null
  }
  if ('real_reason' in body) {
    // The table allows a reason only on an excuse, so the page must send the kind with it.
    if (body.real_reason !== null && body.kind !== 'excuse') return json({ error: 'A real reason needs a false objection.' }, 400)
    if (body.real_reason !== null && !REAL_REASONS.includes(body.real_reason as (typeof REAL_REASONS)[number]))
      return json({ error: 'Unknown reason.' }, 400)
    patch.real_reason = body.real_reason
  }
  if ('product' in body) {
    if (typeof body.product !== 'string') return json({ error: 'Bad request' }, 400)
    const product = cleanProduct(body.product)
    if (product.length > MAX_PRODUCT_LENGTH) return json({ error: `Product name too long (max ${MAX_PRODUCT_LENGTH} characters).` }, 400)
    patch.product = product
  }
  for (const k of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
    if (!(k in body)) continue
    const v = body[k]
    if (typeof v !== 'string') return json({ error: 'Bad request' }, 400)
    const t = v.trim()
    if (t.length > LIMITS[k]) return json({ error: `Too long (max ${LIMITS[k]} characters).` }, 400)
    if (k === 'text_ar' && !t) return json({ error: 'The objection cannot be empty.' }, 400)
    patch[k] = t
  }
  if ('trainer_realism' in body) {
    const r = body.trainer_realism
    if (r !== null && (typeof r !== 'number' || !Number.isInteger(r) || r < 1 || r > 5))
      return json({ error: 'Realism must be 1 to 5.' }, 400)
    patch.trainer_realism = r
  }
  if (Object.keys(patch).length === 0) return json({ error: 'Nothing to change.' }, 400)
  patch.reviewed_at = new Date().toISOString()

  const admin = createAdminClient()
  let update = admin.from('workshop_objections').update(patch).eq('id', body.id)
  // The page sends the rep's fields as it loaded them. If the rep edited any of them meanwhile,
  // nothing is saved and the trainer gets the new version, so no newer wording is overwritten.
  const seen = body.seen as Record<string, unknown> | undefined
  if (seen !== undefined) {
    if (!seen || typeof seen !== 'object') return json({ error: 'Bad request' }, 400)
    for (const k of REP_FIELDS) {
      const v = seen[k]
      if (v === null) update = update.is(k, null)
      else if (typeof v === 'string' || typeof v === 'boolean') update = update.eq(k, v)
      else return json({ error: 'Bad request' }, 400)
    }
  }
  const { data, error } = await update.select(COLUMNS)
  if (error) return json({ error: 'Could not save. Try again.' }, 500)
  if (!data?.length) {
    const { data: now } = seen ? await admin.from('workshop_objections').select(COLUMNS).eq('id', body.id) : { data: null }
    if (now?.length) return json({ error: 'The rep just changed this entry. Check it again.', objection: now[0] }, 409)
    return json({ error: 'Not found' }, 404)
  }
  const saved = data[0] as Record<string, unknown>
  // A rejected entry is never used, so its voice recording is deleted.
  if (patch.review_status === 'rejected' && saved.audio_path) {
    const db = createAdminClient()
    const { error: removeError } = await db.storage.from(OBJECTION_AUDIO_BUCKET).remove([String(saved.audio_path)])
    if (!removeError) {
      await db.from('workshop_objections').update({ audio_path: '' }).eq('id', body.id)
      saved.audio_path = ''
    }
  }
  return json({ objection: saved })
}

/** A short-lived link to play an entry's recording. */
async function audioLink(id: string) {
  const db = createAdminClient()
  const { data, error } = await db.from('workshop_objections').select('audio_path').eq('id', id)
  if (error) return json({ error: 'Could not load the recording.' }, 500)
  const path = (data?.[0] as { audio_path?: string } | undefined)?.audio_path
  if (!path) return json({ error: 'No recording for this entry.' }, 404)
  const { data: signed, error: signError } = await db.storage.from(OBJECTION_AUDIO_BUCKET).createSignedUrl(path, AUDIO_LINK_SECONDS)
  if (signError || !signed?.signedUrl) return json({ error: 'Could not load the recording.' }, 500)
  return json({ url: signed.signedUrl })
}
