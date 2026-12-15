import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { checkRateLimit, clientIp } from '@/lib/rate-limit'
import { OBJECTION_AUDIO_BUCKET, OBJECTION_ID_RE as UUID_RE, OBJECTION_KINDS, OUTCOMES, REAL_REASONS, MAX_PRODUCT_LENGTH, cleanProduct, ownerHash } from '@/lib/objection-board'

/**
 * Iraqi Objection Bank (public/objections.html). Open without a StyleShift account:
 * anyone with the link can add. Each browser keeps a random secret key (X-Board-Key) and
 * sees, rates, edits and deletes only the entries it added; the table stores a hash of the key, never the key.
 * Writes are rate limited per connection.
 */

const STYLES = ['driver', 'expressive', 'amiable', 'analytical', 'unverified'] as const
const COLUMNS = 'id, product, style, kind, real_reason, outcome, text_ar, context, rebuttal, code_switch, realism, created_at, review_status'
const LIMITS = { text_ar: 500, context: 120, rebuttal: 300 }

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** A value from a fixed list; undefined when not given, false when given but unknown. */
function pickFrom<T extends string>(list: readonly T[], v: unknown): T | undefined | false {
  if (v === undefined || v === null || v === '') return undefined
  return list.includes(v as T) ? (v as T) : false
}

const LOCKED = 'This entry was already reviewed by the trainer, or no longer exists.'

/** The fields a rep writes, checked the same way for a new entry and for an edit. */
function parseEntry(body: Record<string, unknown>) {
  const style = body.style as (typeof STYLES)[number]
  if (!STYLES.includes(style)) return { error: 'Pick a Social Style.' }
  // An older page sends no kind: it only collected objections.
  const kind = pickFrom(OBJECTION_KINDS, body.kind)
  if (kind === false) return { error: 'Pick what the doctor said.' }
  const realReason = pickFrom(REAL_REASONS, body.realReason)
  if (realReason === false) return { error: 'Unknown reason.' }
  const outcome = pickFrom(OUTCOMES, body.outcome)
  if (outcome === false) return { error: 'Unknown result.' }
  const rebuttal = text(body.rebuttal)
  const product = cleanProduct(body.product)
  if (product.length > MAX_PRODUCT_LENGTH) return { error: `Product name too long (max ${MAX_PRODUCT_LENGTH} characters).` }
  const row = {
    // An older page sends no product: it is saved empty.
    product,
    style,
    kind: kind ?? 'objection',
    // A real reason belongs only to an excuse, and a result only to a reply.
    real_reason: kind === 'excuse' ? (realReason ?? null) : null,
    outcome: rebuttal ? (outcome ?? null) : null,
    text_ar: text(body.text_ar),
    context: text(body.context),
    rebuttal,
    code_switch: body.codeSwitch === true,
  }
  if (!row.text_ar) return { error: 'Write the objection.' }
  for (const k of Object.keys(LIMITS) as (keyof typeof LIMITS)[])
    if (row[k].length > LIMITS[k]) return { error: `Too long (max ${LIMITS[k]} characters).` }
  return { row }
}

export async function GET(request: Request) {
  const owner = ownerHash(request)
  if (!owner) return json({ error: 'Bad request' }, 400)
  const { data, error } = await createAdminClient()
    .from('workshop_objections')
    .select(COLUMNS)
    .eq('owner_hash', owner)
    .order('created_at', { ascending: false })
    .limit(200)
  if (error) return json({ error: 'Could not load the board.' }, 500)
  return json({ objections: data ?? [] })
}

export async function POST(request: Request) {
  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return json({ error: 'Bad request' }, 400)
  }
  if (!body || typeof body !== 'object') return json({ error: 'Bad request' }, 400)
  const owner = ownerHash(request)
  if (!owner) return json({ error: 'Bad request' }, 400)

  // A workshop room shares one connection, so that limit fits a full room; the per-browser
  // limit stops one phone from flooding the bank.
  if (!(await checkRateLimit('objections', clientIp(request), 300, 600)) ||
      !(await checkRateLimit('objections-key', owner, 40, 600)))
    return json({ error: 'Too many entries from this connection. Wait a few minutes.' }, 429)

  const admin = createAdminClient()

  if (body.action === 'add') {
    const entry = parseEntry(body)
    if ('error' in entry) return json({ error: entry.error }, 400)
    const { data, error } = await admin.from('workshop_objections').insert({ ...entry.row, owner_hash: owner }).select(COLUMNS).single()
    if (error) return json({ error: 'Could not save. Try again.' }, 500)
    return json({ objection: data })
  }

  // A rep may change or delete an own entry only until the trainer reviews it.
  if (body.action === 'edit') {
    if (typeof body.id !== 'string' || !UUID_RE.test(body.id)) return json({ error: 'Bad request' }, 400)
    const entry = parseEntry(body)
    if ('error' in entry) return json({ error: entry.error }, 400)
    const { data, error } = await admin
      .from('workshop_objections')
      .update(entry.row)
      .eq('id', body.id)
      .eq('owner_hash', owner)
      .eq('review_status', 'pending')
      .select(COLUMNS)
    if (error) return json({ error: 'Could not save. Try again.' }, 500)
    if (!data?.length) return json({ error: LOCKED }, 409)
    return json({ objection: data[0] })
  }

  if (body.action === 'delete') {
    if (typeof body.id !== 'string' || !UUID_RE.test(body.id)) return json({ error: 'Bad request' }, 400)
    const { data: found, error: findError } = await admin
      .from('workshop_objections')
      .select('id, audio_path')
      .eq('id', body.id)
      .eq('owner_hash', owner)
      .eq('review_status', 'pending')
    if (findError) return json({ error: 'Could not delete. Try again.' }, 500)
    const row = found?.[0] as { audio_path?: string } | undefined
    if (!row) return json({ error: LOCKED }, 409)
    // The recording goes first: a deleted entry must never leave the rep's voice behind.
    if (row.audio_path) {
      const { error: removeError } = await admin.storage.from(OBJECTION_AUDIO_BUCKET).remove([row.audio_path])
      if (removeError) return json({ error: 'Could not delete. Try again.' }, 500)
    }
    const { data: gone, error } = await admin
      .from('workshop_objections')
      .delete()
      .eq('id', body.id)
      .eq('owner_hash', owner)
      .eq('review_status', 'pending')
      .select('id, audio_path')
    if (error) return json({ error: 'Could not delete. Try again.' }, 500)
    if (!gone?.length) return json({ error: LOCKED }, 409)
    // A recording linked after the first look was not removed above.
    const late = (gone[0] as { audio_path?: string }).audio_path
    if (late && late !== row.audio_path) {
      const { error: lateError } = await admin.storage.from(OBJECTION_AUDIO_BUCKET).remove([late])
      if (lateError) console.error('[objections] recording left behind after delete', late)
    }
    return json({ ok: true })
  }

  if (body.action === 'rate') {
    const realism = body.realism
    if (typeof body.id !== 'string' || !UUID_RE.test(body.id)) return json({ error: 'Bad request' }, 400)
    if (typeof realism !== 'number' || !Number.isInteger(realism) || realism < 1 || realism > 5)
      return json({ error: 'Rating must be 1 to 5.' }, 400)
    const { data, error } = await admin
      .from('workshop_objections')
      .update({ realism })
      .eq('id', body.id)
      .eq('owner_hash', owner)
      .select('id')
    if (error) return json({ error: 'Could not save. Try again.' }, 500)
    if (!data?.length) return json({ error: 'Not found' }, 404)
    return json({ ok: true })
  }

  return json({ error: 'Bad request' }, 400)
}
