import { createAdminClient } from '@/lib/supabase-admin'
import { checkRateLimit, clientIp } from '@/lib/rate-limit'
import { ownerHash } from '@/lib/objection-board'
import {
  CONSENT_VERSION, EXPERIENCE, EXPOSURES, INPUT_METHODS, ITEM_ID_RE, LANGUAGE_MIX, MODES, MODE_KINDS, OFF, REGIONS,
  REGISTERS, ROLES, THINKING_AUDIO_BUCKET, UUID_RE, displayText, isApproved, json, normalizeSearch, pickFrom,
  publicItem, text, thinkingEnabled, type ItemRow, type Mode,
} from '@/lib/thinking-bank'

/**
 * Smart Questions bank, participant side (public/thinking.html). No StyleShift account: the
 * browser's secret key (X-Board-Key) identifies its own answers. This route never grants trainer
 * access and never returns skill names, hints before an attempt, style labels or sample answers.
 *
 * GET ?stage=c         the approved spontaneous situations (mode C) only.
 * GET ?stage=d | ba     after the C block is finished or skipped: the approved items for D, or for B and A.
 * POST action=consent | profile | submit | edit | delete | hint | c_done | withdraw
 */

const ITEM_COLUMNS = 'id, skill, code, kind, version, text_ar, text_ar_f, trainer_text_ar, trainer_text_ar_f, trainer_only, review_status, approved_version'
const MINE_COLUMNS = 'id, client_id, item_id, context_id, mode, skipped, guided, register_choice, input_method, participant_text, raw_asr, rationale, review_status, audio_path, created_at'
const PROFILE_COLUMNS = 'pseudonym, region, role, experience_band, therapy_area, language_mix, consent_version, consent_text_at, consent_audio, consent_training, c_block_done_at'
const LIMITS = { participant_text: 1000, raw_asr: 1000, rationale: 600 }
const C_KINDS = MODE_KINDS.C
/** D needs situations, guided questions, contexts and registers; B and A need the reference sentences. */
const D_KINDS = ['situation', 'guided', 'base_situation', 'context', 'register']
const BA_KINDS = ['worksheet', 'practice', 'alternate']

type Admin = ReturnType<typeof createAdminClient>
type Participant = {
  consent_text_at: string | null; consent_audio: boolean; consent_training: boolean; c_block_done_at: string | null
}

async function participant(admin: Admin, owner: string): Promise<Participant | null> {
  const { data } = await admin.from('thinking_participants').select(PROFILE_COLUMNS).eq('owner_hash', owner)
  return (data?.[0] as Participant | undefined) ?? null
}

async function approvedItems(admin: Admin, kinds: readonly string[]) {
  const { data, error } = await admin.from('thinking_items').select(ITEM_COLUMNS).in('kind', kinds as string[]).eq('review_status', 'approved')
  if (error) return null
  return ((data ?? []) as ItemRow[]).filter(r => !r.trainer_only && isApproved(r))
}

export async function GET(request: Request) {
  if (!thinkingEnabled()) return OFF()
  const owner = ownerHash(request)
  if (!owner) return json({ error: 'Bad request' }, 400)
  const admin = createAdminClient()
  const me = await participant(admin, owner)
  const stage = new URL(request.url).searchParams.get('stage') ?? 'c'
  let items: ItemRow[] | null = []
  if (stage === 'c') items = await approvedItems(admin, C_KINDS)
  else if (stage === 'd' || stage === 'ba') {
    // References and hints unlock only after the spontaneous block, so they cannot shape the C answers.
    // The B/A reference sentences are sent only when the page reaches B, not during D.
    if (!me?.c_block_done_at) return json({ error: 'Finish or skip the first part first.', locked: true }, 403)
    items = await approvedItems(admin, stage === 'd' ? D_KINDS : BA_KINDS)
  } else return json({ error: 'Bad request' }, 400)
  if (!items) return json({ error: 'Could not load the questions.' }, 500)

  const { data: mine, error } = await admin.from('thinking_contributions').select(MINE_COLUMNS).eq('owner_hash', owner).order('created_at', { ascending: false }).limit(300)
  if (error) return json({ error: 'Could not load your answers.' }, 500)
  return json({ participant: me, consentVersion: CONSENT_VERSION, items: items.map(publicItem), mine: mine ?? [] })
}

export async function POST(request: Request) {
  if (!thinkingEnabled()) return OFF()
  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return json({ error: 'Bad request' }, 400)
  }
  if (!body || typeof body !== 'object') return json({ error: 'Bad request' }, 400)
  const owner = ownerHash(request)
  if (!owner) return json({ error: 'Bad request' }, 400)
  // A workshop room shares one connection; the per-browser limit stops one phone flooding the bank.
  if (!(await checkRateLimit('thinking', clientIp(request), 400, 600)) ||
      !(await checkRateLimit('thinking-key', owner, 120, 600)))
    return json({ error: 'Too many requests. Wait a few minutes.' }, 429)

  const admin = createAdminClient()
  switch (body.action) {
    case 'consent': return consent(admin, owner, body)
    case 'profile': return profile(admin, owner, body)
    case 'submit': return submit(admin, owner, body)
    case 'edit': return edit(admin, owner, body)
    case 'delete': return remove(admin, owner, body)
    case 'hint': return hint(admin, owner, body)
    case 'c_done': return cDone(admin, owner)
    case 'withdraw': return withdraw(admin, owner, body)
    default: return json({ error: 'Bad request' }, 400)
  }
}

async function consent(admin: Admin, owner: string, body: Record<string, unknown>) {
  if (body.text !== true) return json({ error: 'Saving your text needs your agreement.' }, 400)
  if (typeof body.audio !== 'boolean' || typeof body.training !== 'boolean') return json({ error: 'Bad request' }, 400)
  if (body.version !== CONSENT_VERSION) return json({ error: 'The page is out of date. Reload it.' }, 409)
  const now = new Date().toISOString()
  const before = await participant(admin, owner)
  const { error } = await admin.from('thinking_participants').upsert({
    owner_hash: owner, consent_version: CONSENT_VERSION, consent_text_at: before?.consent_text_at ?? now,
    consent_audio: body.audio, consent_training: body.training, consent_updated_at: now, updated_at: now,
  }, { onConflict: 'owner_hash' })
  if (error) return json({ error: 'Could not save. Try again.' }, 500)
  // Turning audio off deletes every kept clip of this browser.
  if (before?.consent_audio && !body.audio) {
    const res = await deleteAudio(admin, owner)
    if (res) return res
  }
  return json({ ok: true, participant: await participant(admin, owner) })
}

async function profile(admin: Admin, owner: string, body: Record<string, unknown>) {
  const me = await participant(admin, owner)
  if (!me?.consent_text_at) return json({ error: 'Agree first.' }, 403)
  const pick = <T extends string>(list: readonly T[], v: unknown) => (list.includes(v as T) ? (v as T) : '')
  const patch = {
    pseudonym: text(body.pseudonym).slice(0, 40),
    region: pick(REGIONS, body.region),
    role: pick(ROLES, body.role),
    experience_band: pick(EXPERIENCE, body.experience_band),
    therapy_area: text(body.therapy_area).slice(0, 60),
    language_mix: pick(LANGUAGE_MIX, body.language_mix),
    updated_at: new Date().toISOString(),
  }
  const { error } = await admin.from('thinking_participants').update(patch).eq('owner_hash', owner)
  if (error) return json({ error: 'Could not save. Try again.' }, 500)
  return json({ ok: true })
}

async function loadItem(admin: Admin, id: unknown): Promise<ItemRow | null> {
  if (typeof id !== 'string' || !ITEM_ID_RE.test(id)) return null
  const { data } = await admin.from('thinking_items').select(ITEM_COLUMNS).eq('id', id)
  const row = data?.[0] as ItemRow | undefined
  return row && !row.trainer_only && isApproved(row) ? row : null
}

async function submit(admin: Admin, owner: string, body: Record<string, unknown>) {
  const me = await participant(admin, owner)
  if (!me?.consent_text_at) return json({ error: 'Agree to saving your text first.' }, 403)
  if (typeof body.clientId !== 'string' || !UUID_RE.test(body.clientId)) return json({ error: 'Bad request' }, 400)
  if (body.sessionId !== undefined && (typeof body.sessionId !== 'string' || !UUID_RE.test(body.sessionId))) return json({ error: 'Bad request' }, 400)
  const mode = pickFrom(MODES, body.mode)
  if (!mode) return json({ error: 'Bad request' }, 400)
  if (mode !== 'C' && !me.c_block_done_at) return json({ error: 'Finish or skip the first part first.' }, 403)

  const item = await loadItem(admin, body.itemId)
  if (!item || !MODE_KINDS[mode as Mode].includes(item.kind)) return json({ error: 'This question is not available.' }, 404)
  if (mode === 'D' && item.kind === 'situation' && item.skill === 'clarity') return json({ error: 'Bad request' }, 400)

  const form = body.addressForm === 'f' ? 'f' : 'm'
  let context: ItemRow | null = null
  let reference = displayText(item, form)
  if (mode === 'D') {
    context = await loadItem(admin, body.contextId)
    if (!context || context.kind !== 'context') return json({ error: 'This question is not available.' }, 404)
    reference = `${displayText(context, form)}\n${reference}`
  }
  const register = pickFrom(REGISTERS, body.registerChoice)
  if (register === false || (register && !(mode === 'D' && item.kind === 'base_situation'))) return json({ error: 'Bad request' }, 400)

  const skipped = body.skipped === true
  const method = skipped ? 'none' : pickFrom(INPUT_METHODS, body.inputMethod) || 'typed'
  const exposureItem = pickFrom(EXPOSURES, body.exposureItem)
  const exposureSkill = pickFrom(EXPOSURES, body.exposureSkill)
  if (exposureItem === false || exposureSkill === false) return json({ error: 'Bad request' }, 400)
  const row = {
    participant_text: skipped ? '' : text(body.text),
    raw_asr: skipped ? '' : text(body.rawAsr),
    rationale: skipped ? '' : text(body.rationale),
  }
  for (const k of Object.keys(LIMITS) as (keyof typeof LIMITS)[])
    if (row[k].length > LIMITS[k]) return json({ error: `Too long (max ${LIMITS[k]} characters).` }, 400)
  if (!skipped && !row.participant_text && !register) return json({ error: 'Write or record your answer, or skip.' }, 400)
  if (mode === 'A' && !skipped && method === 'typed') return json({ error: 'This part needs your voice.' }, 400)
  const duration = typeof body.durationMs === 'number' && Number.isInteger(body.durationMs) && body.durationMs >= 0 && body.durationMs <= 120000 ? body.durationMs : null

  // A hint in C is served only after a first attempt or skip (see hint()): such an answer is guided.
  // In D the guided question (H) is part of the task for every skill except clarity.
  const guided = body.guided === true || (mode === 'D' && item.kind === 'situation')
  const { data, error } = await admin.from('thinking_contributions').insert({
    client_id: body.clientId,
    owner_hash: owner,
    session_id: body.sessionId ?? null,
    item_id: item.id,
    item_version: item.version,
    context_id: context?.id ?? null,
    mode,
    skill: item.skill,
    register_choice: register ?? null,
    skipped,
    guided,
    exposure_item: exposureItem ?? 'unknown',
    exposure_skill: exposureSkill ?? 'unknown',
    input_method: method,
    is_read_speech: mode === 'A' && (method === 'voice' || method === 'voice_edited'),
    address_form: form,
    reference_text: reference,
    ...row,
    duration_ms: duration,
    consent_version: CONSENT_VERSION,
    search_text: normalizeSearch(`${row.participant_text} ${row.rationale}`),
  }).select(MINE_COLUMNS)
  if (error) {
    // A retried submit (same client id) returns the first row instead of a second copy.
    if ((error as { code?: string }).code === '23505') {
      const { data: first } = await admin.from('thinking_contributions').select(MINE_COLUMNS).eq('owner_hash', owner).eq('client_id', body.clientId)
      if (first?.length) return json({ contribution: first[0], duplicate: true })
    }
    return json({ error: 'Could not save. Try again.' }, 500)
  }
  return json({ contribution: data?.[0] })
}

/** The rep may correct an own answer at any time; an approved answer goes back for review. */
async function edit(admin: Admin, owner: string, body: Record<string, unknown>) {
  if (typeof body.id !== 'string' || !UUID_RE.test(body.id)) return json({ error: 'Bad request' }, 400)
  const t = text(body.text), r = text(body.rationale)
  if (!t) return json({ error: 'Write your answer.' }, 400)
  if (t.length > LIMITS.participant_text || r.length > LIMITS.rationale) return json({ error: 'Too long.' }, 400)
  const { data: found } = await admin.from('thinking_contributions').select('id, content_version, review_status, skipped').eq('id', body.id).eq('owner_hash', owner)
  const row = found?.[0] as { content_version: number; review_status: string; skipped: boolean } | undefined
  if (!row || row.skipped) return json({ error: 'Not found' }, 404)
  const { data, error } = await admin.from('thinking_contributions').update({
    participant_text: t, rationale: r, search_text: normalizeSearch(`${t} ${r}`),
    content_version: row.content_version + 1,
    review_status: row.review_status === 'pending' ? 'pending' : 'needs_review',
    updated_at: new Date().toISOString(),
  }).eq('id', body.id).eq('owner_hash', owner).eq('content_version', row.content_version).select(MINE_COLUMNS)
  if (error) return json({ error: 'Could not save. Try again.' }, 500)
  if (!data?.length) return json({ error: 'Changed elsewhere. Reload.' }, 409)
  return json({ contribution: data[0] })
}

async function remove(admin: Admin, owner: string, body: Record<string, unknown>) {
  if (typeof body.id !== 'string' || !UUID_RE.test(body.id)) return json({ error: 'Bad request' }, 400)
  const { data: found, error: findError } = await admin.from('thinking_contributions').select('id, audio_path').eq('id', body.id).eq('owner_hash', owner)
  if (findError) return json({ error: 'Could not delete. Try again.' }, 500)
  const row = found?.[0] as { audio_path: string } | undefined
  if (!row) return json({ error: 'Not found' }, 404)
  // The recording goes first: a deleted answer must never leave the rep's voice behind.
  if (row.audio_path) {
    const { error } = await admin.storage.from(THINKING_AUDIO_BUCKET).remove([row.audio_path])
    if (error) return json({ error: 'Could not delete. Try again.' }, 500)
  }
  const { error } = await admin.from('thinking_contributions').delete().eq('id', body.id).eq('owner_hash', owner)
  if (error) return json({ error: 'Could not delete. Try again.' }, 500)
  return json({ ok: true })
}

/** The guided question for a C situation, only after this browser answered or skipped it. */
async function hint(admin: Admin, owner: string, body: Record<string, unknown>) {
  const item = await loadItem(admin, body.itemId)
  if (!item || item.kind !== 'situation' || !item.skill) return json({ error: 'No hint for this one.' }, 404)
  const { data: tried } = await admin.from('thinking_contributions').select('id').eq('owner_hash', owner).eq('item_id', item.id).eq('mode', 'C')
  if (!tried?.length) return json({ error: 'Try it first, or skip it.' }, 403)
  const { data } = await admin.from('thinking_items').select(ITEM_COLUMNS).eq('skill', item.skill).eq('kind', 'guided')
  const h = ((data ?? []) as ItemRow[]).find(r => !r.trainer_only && isApproved(r))
  if (!h) return json({ error: 'No hint for this one.' }, 404)
  return json({ hint: publicItem(h) })
}

async function cDone(admin: Admin, owner: string) {
  const me = await participant(admin, owner)
  if (!me?.consent_text_at) return json({ error: 'Agree first.' }, 403)
  if (me.c_block_done_at) return json({ ok: true })
  const { error } = await admin.from('thinking_participants').update({ c_block_done_at: new Date().toISOString() }).eq('owner_hash', owner)
  if (error) return json({ error: 'Could not save. Try again.' }, 500)
  return json({ ok: true })
}

/** Removes every kept clip of this browser. Returns a response only on failure. */
async function deleteAudio(admin: Admin, owner: string) {
  const { data, error } = await admin.from('thinking_contributions').select('id, audio_path').eq('owner_hash', owner).neq('audio_path', '')
  if (error) return json({ error: 'Could not delete the recordings. Try again.' }, 500)
  const paths = ((data ?? []) as { audio_path: string }[]).map(r => r.audio_path).filter(Boolean)
  if (paths.length) {
    const { error: removeError } = await admin.storage.from(THINKING_AUDIO_BUCKET).remove(paths)
    if (removeError) return json({ error: 'Could not delete the recordings. Try again.' }, 500)
    await admin.from('thinking_contributions').update({ audio_path: '' }).eq('owner_hash', owner).neq('audio_path', '')
  }
  return null
}

/**
 * Withdrawal from this device (or another one, with the recovery code = the same key):
 *  all      every answer, recording and profile of this browser
 *  audio    every recording; answers stay
 *  training model-training consent off; answers stay for exercises
 */
async function withdraw(admin: Admin, owner: string, body: Record<string, unknown>) {
  const now = new Date().toISOString()
  if (body.scope === 'training') {
    const { error } = await admin.from('thinking_participants').update({ consent_training: false, consent_updated_at: now }).eq('owner_hash', owner)
    return error ? json({ error: 'Could not save. Try again.' }, 500) : json({ ok: true })
  }
  if (body.scope !== 'audio' && body.scope !== 'all') return json({ error: 'Bad request' }, 400)
  const failed = await deleteAudio(admin, owner)
  if (failed) return failed
  if (body.scope === 'audio') {
    const { error } = await admin.from('thinking_participants').update({ consent_audio: false, consent_updated_at: now }).eq('owner_hash', owner)
    return error ? json({ error: 'Could not save. Try again.' }, 500) : json({ ok: true })
  }
  // Deleting the participant row deletes every answer (on delete cascade).
  const { error } = await admin.from('thinking_participants').delete().eq('owner_hash', owner)
  if (error) return json({ error: 'Could not delete. Try again.' }, 500)
  return json({ ok: true })
}
