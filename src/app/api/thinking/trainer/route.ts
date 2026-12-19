import { createHash, timingSafeEqual } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase-admin'
import { checkRateLimit, clientIp } from '@/lib/rate-limit'
import { buildSeed, seedRow } from '@/lib/thinking-seed'
import {
  CONTEXT_FIELDS, LABELS, MODES, OFF, REVIEW_STATUSES, SCALES, THINKING_AUDIO_BUCKET, UUID_RE, ITEM_ID_RE,
  csvCell, json, normalizeSearch, thinkingEnabled,
} from '@/lib/thinking-bank'

/**
 * Trainer workspace for the Smart Questions bank (public/thinking-trainer.html), "مراجعة بنك الأسئلة الذكية".
 * Every request needs X-Trainer-Key equal to THINKING_TRAINER_KEY, or, when that is not set, to the
 * Objection Bank's OBJECTIONS_TRAINER_KEY (the owner uses one trainer key for both workspaces).
 * With no key configured, or the feature off, the route answers 404.
 * The participant link never grants this access. Raw records are never overwritten.
 *
 * GET ?view=items | contributions
 * POST action=seed | item_review | review | audio | export
 */

const MIN_KEY_LENGTH = 16
const AUDIO_LINK_SECONDS = 600
const SKILL_NAMES = ['clarity', 'accuracy', 'precision', 'relevance', 'depth', 'breadth', 'logic', 'significance', 'fairness'] as const

type Admin = ReturnType<typeof createAdminClient>
type Row = Record<string, unknown>

const sameSecret = (given: string, expected: string) => {
  const a = Buffer.from(given), b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

async function guard(request: Request) {
  if (!thinkingEnabled()) return OFF()
  // One trainer key for both workspaces unless the owner sets a separate THINKING_TRAINER_KEY.
  const expected = process.env.THINKING_TRAINER_KEY || process.env.OBJECTIONS_TRAINER_KEY || ''
  if (expected.length < MIN_KEY_LENGTH) return OFF()
  if (!(await checkRateLimit('thinking-trainer', clientIp(request), 300, 600)))
    return json({ error: 'Too many requests. Wait a few minutes.' }, 429)
  if (!sameSecret(request.headers.get('x-trainer-key') ?? '', expected)) return json({ error: 'Wrong trainer key.' }, 401)
  return null
}

/** A stable pseudonymous contributor id; the browser hash itself is never returned. */
const contributorId = (ownerHash: string) => createHash('sha256').update(`thinking:${ownerHash}`).digest('hex').slice(0, 10)

/** Train/dev/test by contributor, so one person's answers never sit in two splits. */
const splitFor = (ownerHash: string) => {
  const n = parseInt(createHash('sha256').update(`split:${ownerHash}`).digest('hex').slice(0, 8), 16) % 10
  return n < 8 ? 'train' : n === 8 ? 'dev' : 'test'
}

async function participantsByHash(admin: Admin, hashes: string[]) {
  const map = new Map<string, Row>()
  if (!hashes.length) return map
  const { data } = await admin.from('thinking_participants')
    .select('owner_hash, pseudonym, region, role, experience_band, therapy_area, language_mix, consent_version, consent_text_at, consent_audio, consent_training')
    .in('owner_hash', [...new Set(hashes)])
  for (const p of (data ?? []) as Row[]) map.set(String(p.owner_hash), p)
  return map
}

export async function GET(request: Request) {
  const blocked = await guard(request)
  if (blocked) return blocked
  const admin = createAdminClient()
  const view = new URL(request.url).searchParams.get('view') ?? 'contributions'
  if (view === 'items') {
    const { data, error } = await admin.from('thinking_items').select('*').order('id', { ascending: true }).limit(2000)
    if (error) return json({ error: 'Could not load the bank.' }, 500)
    return json({ items: data ?? [] })
  }
  if (view !== 'contributions') return json({ error: 'Bad request' }, 400)
  const { data, error } = await admin.from('thinking_contributions').select('*').order('created_at', { ascending: false }).limit(3000)
  if (error) return json({ error: 'Could not load the answers.' }, 500)
  const rows = (data ?? []) as Row[]
  const people = await participantsByHash(admin, rows.map(r => String(r.owner_hash)))
  const out: Row[] = rows.map(r => {
    const p: Row = people.get(String(r.owner_hash)) ?? {}
    const { owner_hash, audio_path, ...rest } = r
    return {
      ...rest,
      contributor: contributorId(String(owner_hash)),
      pseudonym: p.pseudonym ?? '', region: p.region ?? '', role: p.role ?? '', experience_band: p.experience_band ?? '',
      therapy_area: p.therapy_area ?? '', language_mix: p.language_mix ?? '',
      consent_training: p.consent_training === true,
      consent_audio: p.consent_audio === true,
      // Playable only while the rep's current consent still allows it.
      has_audio: Boolean(audio_path) && p.consent_audio === true,
    }
  })
  // Live answers only: seed rows, demo rows and skips are counted apart.
  const live = out.filter(r => !r.is_demo && !r.skipped)
  const gaps: Record<string, Record<string, number>> = {}
  for (const s of SKILL_NAMES) gaps[s] = { A: 0, B: 0, C: 0, D: 0 }
  for (const r of live) if (r.skill && gaps[String(r.skill)]) gaps[String(r.skill)][String(r.mode)]++
  return json({
    contributions: out,
    counts: {
      answers: live.length,
      skips: out.filter(r => r.skipped && !r.is_demo).length,
      contributors: new Set(live.map(r => r.contributor)).size,
      demo: out.filter(r => r.is_demo).length,
      bySkillAndMode: gaps,
    },
  })
}

export async function POST(request: Request) {
  const blocked = await guard(request)
  if (blocked) return blocked
  let body: Row
  try {
    body = await request.json()
  } catch {
    return json({ error: 'Bad request' }, 400)
  }
  if (!body || typeof body !== 'object') return json({ error: 'Bad request' }, 400)
  const admin = createAdminClient()
  switch (body.action) {
    case 'seed': return seed(admin)
    case 'item_review': return itemReview(admin, body)
    case 'review': return review(admin, body)
    case 'audio': return audioLink(admin, body)
    case 'export': return exportData(admin, body)
    default: return json({ error: 'Bad request' }, 400)
  }
}

/** Loads the seed bank. An id that exists is never touched, so edits and review states are kept. */
async function seed(admin: Admin) {
  const rows = buildSeed().map(seedRow)
  const { data, error } = await admin.from('thinking_items').upsert(rows, { onConflict: 'id', ignoreDuplicates: true }).select('id')
  if (error) return json({ error: 'Could not load the seed bank.' }, 500)
  return json({ ok: true, total: rows.length, added: data?.length ?? 0 })
}

const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim().length <= max ? v.trim() : null)

async function itemReview(admin: Admin, body: Row) {
  if (typeof body.id !== 'string' || !ITEM_ID_RE.test(body.id)) return json({ error: 'Bad request' }, 400)
  if (typeof body.seenVersion !== 'number') return json({ error: 'Bad request' }, 400)
  const { data: found } = await admin.from('thinking_items').select('*').eq('id', body.id)
  const row = found?.[0] as Row | undefined
  if (!row) return json({ error: 'Not found' }, 404)
  if (row.version !== body.seenVersion) return json({ error: 'This item changed. Check it again.', item: row }, 409)

  const patch: Row = { updated_at: new Date().toISOString(), reviewed_at: new Date().toISOString() }
  let edited = false
  for (const [k, max] of [['trainer_text_ar', 1200], ['trainer_text_ar_f', 1200]] as const) {
    if (!(k in body)) continue
    const v = str(body[k], max)
    if (v === null) return json({ error: 'Too long.' }, 400)
    if (v !== row[k]) { patch[k] = v; edited = true }
  }
  for (const [k, max] of [['review_note', 500], ['suggested_revision', 500]] as const) {
    if (!(k in body)) continue
    const v = str(body[k], max)
    if (v === null) return json({ error: 'Too long.' }, 400)
    patch[k] = v
  }
  if ('duplicate_of' in body) {
    if (body.duplicate_of !== null && (typeof body.duplicate_of !== 'string' || !ITEM_ID_RE.test(body.duplicate_of))) return json({ error: 'Bad request' }, 400)
    patch.duplicate_of = body.duplicate_of
  }
  if ('status' in body && !REVIEW_STATUSES.includes(body.status as (typeof REVIEW_STATUSES)[number])) return json({ error: 'Unknown status.' }, 400)
  if (edited) {
    // An edit is a new version: it must be reviewed again before participants see it.
    patch.version = Number(row.version) + 1
    if (body.status === 'approved') return json({ error: 'Save the edit first, then review it again.' }, 400)
    patch.review_status = body.status && body.status !== 'approved' ? body.status : 'needs_review'
  } else if ('status' in body) {
    patch.review_status = body.status
    if (body.status === 'approved') patch.approved_version = row.version
  }
  const { data, error } = await admin.from('thinking_items').update(patch).eq('id', body.id).eq('version', body.seenVersion).select('*')
  if (error) return json({ error: 'Could not save. Try again.' }, 500)
  if (!data?.length) return json({ error: 'This item changed. Check it again.' }, 409)
  return json({ item: data[0] })
}

async function review(admin: Admin, body: Row) {
  if (typeof body.id !== 'string' || !UUID_RE.test(body.id)) return json({ error: 'Bad request' }, 400)
  if (typeof body.seenVersion !== 'number') return json({ error: 'Bad request' }, 400)
  const { data: found } = await admin.from('thinking_contributions').select('*').eq('id', body.id)
  const row = found?.[0] as Row | undefined
  if (!row) return json({ error: 'Not found' }, 404)
  // The rep (or another trainer) changed it since this trainer loaded it: never approve a stale version.
  if (row.content_version !== body.seenVersion) return json({ error: 'This answer changed. Check it again.', contribution: row }, 409)

  const now = new Date().toISOString()
  const patch: Row = { reviewed_at: now, updated_at: now }
  let edited = false
  if ('trainer_text' in body) {
    const v = str(body.trainer_text, 1000)
    if (v === null) return json({ error: 'Too long.' }, 400)
    if (v !== row.trainer_text) { patch.trainer_text = v; edited = true }
  }
  for (const [k, max] of [['evidence', 600], ['notes', 1000], ['alt_interpretation', 600]] as const) {
    if (!(k in body)) continue
    const v = str(body[k], max)
    if (v === null) return json({ error: 'Too long.' }, 400)
    patch[k] = v
  }
  if ('labels' in body) {
    if (!Array.isArray(body.labels) || !body.labels.every(l => LABELS.includes(l as (typeof LABELS)[number]))) return json({ error: 'Unknown label.' }, 400)
    patch.labels = [...new Set(body.labels as string[])]
  }
  if ('demonstrated_skills' in body) {
    if (!Array.isArray(body.demonstrated_skills) || !body.demonstrated_skills.every(s => SKILL_NAMES.includes(s as (typeof SKILL_NAMES)[number]))) return json({ error: 'Unknown skill.' }, 400)
    patch.demonstrated_skills = [...new Set(body.demonstrated_skills as string[])]
  }
  for (const k of ['unclear', 'sensitive'] as const) {
    if (!(k in body)) continue
    if (typeof body[k] !== 'boolean') return json({ error: 'Bad request' }, 400)
    patch[k] = body[k]
  }
  if ('duplicate_of' in body) {
    if (body.duplicate_of !== null && (typeof body.duplicate_of !== 'string' || !UUID_RE.test(body.duplicate_of) || body.duplicate_of === body.id)) return json({ error: 'Bad request' }, 400)
    patch.duplicate_of = body.duplicate_of
  }
  if ('annotations' in body) {
    const a = body.annotations as Row
    if (!a || typeof a !== 'object' || Array.isArray(a)) return json({ error: 'Bad request' }, 400)
    const clean: Row = {}
    for (const s of SCALES) if (a[s] !== undefined) {
      if (!['low', 'mid', 'high', ''].includes(String(a[s]))) return json({ error: 'Bad scale value.' }, 400)
      clean[s] = a[s]
    }
    for (const c of CONTEXT_FIELDS) if (a[c] !== undefined) {
      if (typeof a[c] !== 'string' || (a[c] as string).length > 120) return json({ error: 'Bad request' }, 400)
      clean[c] = (a[c] as string).trim()
    }
    patch.annotations = clean
  }
  if ('status' in body && !REVIEW_STATUSES.includes(body.status as (typeof REVIEW_STATUSES)[number])) return json({ error: 'Unknown status.' }, 400)
  if (edited) {
    patch.content_version = Number(row.content_version) + 1
    patch.search_text = normalizeSearch(`${row.participant_text ?? ''} ${patch.trainer_text} ${row.rationale ?? ''}`)
    if (body.status === 'approved') return json({ error: 'Save the edit first, then review it again.' }, 400)
    patch.review_status = body.status && body.status !== 'approved' ? body.status : 'needs_review'
  } else if ('status' in body) {
    patch.review_status = body.status
    if (body.status === 'approved') {
      if (row.skipped) return json({ error: 'A skip cannot be approved.' }, 400)
      patch.approved_version = row.content_version
    }
  }
  const { data, error } = await admin.from('thinking_contributions').update(patch)
    .eq('id', body.id).eq('content_version', body.seenVersion).select('*')
  if (error) return json({ error: 'Could not save. Try again.' }, 500)
  if (!data?.length) return json({ error: 'This answer changed. Check it again.' }, 409)
  const saved = { ...(data[0] as Row) }
  // A rejected answer is never used, so its recording is deleted.
  if (patch.review_status === 'rejected' && saved.audio_path) {
    const { error: removeError } = await admin.storage.from(THINKING_AUDIO_BUCKET).remove([String(saved.audio_path)])
    if (!removeError) {
      await admin.from('thinking_contributions').update({ audio_path: '' }).eq('id', body.id)
      saved.audio_path = ''
    }
  }
  const { owner_hash, audio_path, ...rest } = saved
  return json({ contribution: { ...rest, contributor: contributorId(String(owner_hash)), has_audio: Boolean(audio_path) } })
}

/** A short-lived play link, only while the rep's current consent keeps the recording. */
async function audioLink(admin: Admin, body: Row) {
  if (typeof body.id !== 'string' || !UUID_RE.test(body.id)) return json({ error: 'Bad request' }, 400)
  const { data } = await admin.from('thinking_contributions').select('owner_hash, audio_path').eq('id', body.id)
  const row = data?.[0] as { owner_hash: string; audio_path: string } | undefined
  if (!row?.audio_path) return json({ error: 'No recording for this answer.' }, 404)
  const p = (await participantsByHash(admin, [row.owner_hash])).get(row.owner_hash)
  if (p?.consent_audio !== true) return json({ error: 'The rep no longer agrees to keep this recording.' }, 403)
  const { data: signed, error } = await admin.storage.from(THINKING_AUDIO_BUCKET).createSignedUrl(row.audio_path, AUDIO_LINK_SECONDS)
  if (error || !signed?.signedUrl) return json({ error: 'Could not load the recording.' }, 500)
  return json({ url: signed.signedUrl })
}

const EXPORT_FIELDS = [
  'id', 'mode', 'item_id', 'item_version', 'skill', 'context_id', 'register_choice', 'text', 'participant_text', 'raw_asr',
  'reference_text', 'rationale', 'input_method', 'is_read_speech', 'guided', 'exposure_item', 'exposure_skill',
  'address_form', 'labels', 'demonstrated_skills', 'annotations', 'region', 'experience_band', 'language_mix',
  'contributor', 'split', 'consent_version', 'created_at',
] as const

/**
 * Trainer-authorized exports. Only approved, current (not stale), non-sensitive, non-duplicate,
 * non-demo answers of reps whose CURRENT consent allows it. purpose=training also needs current
 * model-training consent. One mode per file; splits are by contributor.
 */
async function exportData(admin: Admin, body: Row) {
  const format = body.format
  const purpose = body.purpose === 'training' ? 'training' : body.purpose === 'review' ? 'review' : null
  if (!purpose || !['csv', 'json', 'jsonl', 'audio_manifest'].includes(String(format))) return json({ error: 'Bad request' }, 400)
  if (!MODES.includes(body.mode as (typeof MODES)[number])) return json({ error: 'Pick one mode per export.' }, 400)
  const { data, error } = await admin.from('thinking_contributions').select('*').eq('mode', body.mode).eq('review_status', 'approved')
  if (error) return json({ error: 'Could not export.' }, 500)
  const rows = ((data ?? []) as Row[]).filter(r =>
    r.approved_version === r.content_version && !r.sensitive && !r.duplicate_of && !r.is_demo && !r.skipped)
  const people = await participantsByHash(admin, rows.map(r => String(r.owner_hash)))
  const allowed = rows.filter(r => {
    const p = people.get(String(r.owner_hash))
    if (!p?.consent_text_at) return false
    if (purpose === 'training' && p.consent_training !== true) return false
    if (format === 'audio_manifest' && (p.consent_audio !== true || !r.audio_path)) return false
    return true
  })
  const records = allowed.map(r => {
    const p = people.get(String(r.owner_hash))!
    return {
      id: r.id, mode: r.mode, item_id: r.item_id, item_version: r.item_version, skill: r.skill, context_id: r.context_id,
      register_choice: r.register_choice, text: r.trainer_text || r.participant_text, participant_text: r.participant_text,
      raw_asr: r.raw_asr, reference_text: r.reference_text, rationale: r.rationale, input_method: r.input_method,
      is_read_speech: r.is_read_speech, guided: r.guided, exposure_item: r.exposure_item, exposure_skill: r.exposure_skill,
      address_form: r.address_form, labels: r.labels, demonstrated_skills: r.demonstrated_skills, annotations: r.annotations,
      region: p.region, experience_band: p.experience_band, language_mix: p.language_mix,
      contributor: contributorId(String(r.owner_hash)), split: splitFor(String(r.owner_hash)),
      consent_version: r.consent_version, created_at: r.created_at,
      audio_path: r.audio_path,
    }
  })
  const stamp = new Date().toISOString().slice(0, 10)
  const name = `thinking-${purpose}-mode${body.mode}-${stamp}`
  if (format === 'audio_manifest') {
    const lines: string[] = []
    for (const r of records) {
      const { data: signed } = await admin.storage.from(THINKING_AUDIO_BUCKET).createSignedUrl(String(r.audio_path), AUDIO_LINK_SECONDS)
      if (!signed?.signedUrl) continue
      lines.push(JSON.stringify({ id: r.id, mode: r.mode, item_id: r.item_id, text: r.text, raw_asr: r.raw_asr, is_read_speech: r.is_read_speech, contributor: r.contributor, split: r.split, audio_url: signed.signedUrl, url_expires_in_s: AUDIO_LINK_SECONDS }))
    }
    return json({ filename: `${name}-audio.jsonl`, mime: 'application/x-ndjson', count: lines.length, content: lines.join('\n') })
  }
  const clean = records.map(r => Object.fromEntries(EXPORT_FIELDS.map(f => [f, (r as Row)[f]])))
  if (format === 'json') return json({ filename: `${name}.json`, mime: 'application/json', count: clean.length, content: JSON.stringify(clean, null, 2) })
  if (format === 'jsonl') return json({ filename: `${name}.jsonl`, mime: 'application/x-ndjson', count: clean.length, content: clean.map(r => JSON.stringify(r)).join('\n') })
  const csv = [EXPORT_FIELDS.join(','), ...clean.map(r => EXPORT_FIELDS.map(f => csvCell(r[f])).join(','))].join('\r\n')
  return json({ filename: `${name}.csv`, mime: 'text/csv', count: clean.length, content: '\uFEFF' + csv })
}
