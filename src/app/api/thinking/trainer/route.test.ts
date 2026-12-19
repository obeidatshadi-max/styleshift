import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
vi.mock('@/lib/supabase-admin', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: vi.fn(async () => true), clientIp: () => '203.0.113.9' }))
import { createAdminClient } from '@/lib/supabase-admin'
import { fakeAdmin, newState, seededItems, type FakeState } from '@/test/thinkingFakeDb'
import { GET, POST } from './route'

const TRAINER = 't'.repeat(24)
const A = 'a'.repeat(64), B = 'b'.repeat(64)
let state: FakeState

const get = (view: string, key = TRAINER) => GET(new Request(`http://x/api/thinking/trainer?view=${view}`, { headers: { 'x-trainer-key': key } }))
const post = (body: Record<string, unknown>, key = TRAINER) =>
  POST(new Request('http://x/api/thinking/trainer', { method: 'POST', headers: { 'x-trainer-key': key, 'content-type': 'application/json' }, body: JSON.stringify(body) }))

function answer(owner: string, extra: Record<string, unknown> = {}) {
  const row = {
    id: randomUUID(), client_id: randomUUID(), owner_hash: owner, item_id: '01-W1', item_version: 1, mode: 'B', skill: 'clarity',
    participant_text: 'دكتور، ممكن توضحلي؟', raw_asr: '', rationale: '', reference_text: 'ref', trainer_text: '',
    review_status: 'approved', content_version: 1, approved_version: 1, sensitive: false, duplicate_of: null, is_demo: false,
    skipped: false, audio_path: '', labels: [], demonstrated_skills: [], annotations: {}, created_at: new Date().toISOString(), ...extra,
  }
  state.thinking_contributions.push(row)
  return row
}

beforeEach(() => {
  vi.stubEnv('THINKING_BANK_ENABLED', 'true')
  vi.stubEnv('THINKING_TRAINER_KEY', TRAINER)
  state = newState()
  state.thinking_participants = [
    { owner_hash: A, consent_text_at: '2026-12-19', consent_audio: true, consent_training: true, region: 'baghdad', experience_band: '3to5', language_mix: 'mixed' },
    { owner_hash: B, consent_text_at: '2026-12-19', consent_audio: false, consent_training: false, region: 'south', experience_band: 'lt1', language_mix: 'mostly_arabic' },
  ]
  vi.mocked(createAdminClient).mockImplementation(() => fakeAdmin(state) as never)
})
afterEach(() => vi.unstubAllEnvs())

describe('/api/thinking/trainer access', () => {
  it('is 404 when the key is not configured or too short, and 401 for a wrong key', async () => {
    vi.stubEnv('THINKING_TRAINER_KEY', '')
    vi.stubEnv('OBJECTIONS_TRAINER_KEY', '')
    expect((await get('items')).status).toBe(404)
    vi.stubEnv('THINKING_TRAINER_KEY', 'short')
    expect((await get('items', 'short')).status).toBe(404)
    vi.stubEnv('THINKING_TRAINER_KEY', TRAINER)
    expect((await get('items', 'x'.repeat(24))).status).toBe(401)
  })

  it('uses the Objection Bank trainer key when no separate key is set', async () => {
    vi.stubEnv('THINKING_TRAINER_KEY', '')
    vi.stubEnv('OBJECTIONS_TRAINER_KEY', 'o'.repeat(24))
    expect((await get('items', 'o'.repeat(24))).status).toBe(200)
    expect((await get('items', 'x'.repeat(24))).status).toBe(401)
  })

  it('a separate THINKING_TRAINER_KEY replaces the Objection Bank key; a participant board key never works', async () => {
    vi.stubEnv('OBJECTIONS_TRAINER_KEY', 'o'.repeat(24))
    expect((await get('items', 'o'.repeat(24))).status).toBe(401)
    const res = await GET(new Request('http://x/api/thinking/trainer?view=items', { headers: { 'x-board-key': 'k'.repeat(40) } }))
    expect(res.status).toBe(401)
  })
})

describe('seed and bank review', () => {
  it('seeds 104 pending rows once; a second seed adds nothing and keeps trainer edits', async () => {
    const first = await (await post({ action: 'seed' })).json()
    expect(first).toEqual({ ok: true, total: 104, added: 104 })
    expect(state.thinking_items.every(r => r.review_status === 'pending')).toBe(true)
    const w2 = state.thinking_items.find(r => r.id === '01-W2')!
    await post({ action: 'item_review', id: '01-W2', seenVersion: 1, trainer_text_ar: 'دكتور، إذا ماكو زحمة عليك، تكدر تنطيني مثال؟' })
    const second = await (await post({ action: 'seed' })).json()
    expect(second.added).toBe(0)
    expect(state.thinking_items).toHaveLength(104)
    expect(w2.text_ar).toBe('دكتور، للزحمة عليك، تكدر تنطيني مثال؟')
    expect(w2.trainer_text_ar).toBe('دكتور، إذا ماكو زحمة عليك، تكدر تنطيني مثال؟')
  })

  it('an edit is a new version that needs review; a stale approval is refused', async () => {
    state.thinking_items = seededItems()
    const item = state.thinking_items.find(r => r.id === '08-W2')!
    expect((await post({ action: 'item_review', id: '08-W2', seenVersion: 1, status: 'approved' })).status).toBe(200)
    expect(item.approved_version).toBe(1)
    await post({ action: 'item_review', id: '08-W2', seenVersion: 1, trainer_text_ar: 'نص جديد' })
    expect(item.version).toBe(2)
    expect(item.review_status).toBe('needs_review')
    expect((await post({ action: 'item_review', id: '08-W2', seenVersion: 1, status: 'approved' })).status).toBe(409)
    expect((await post({ action: 'item_review', id: '08-W2', seenVersion: 2, trainer_text_ar: 'ثاني', status: 'approved' })).status).toBe(400)
    expect((await post({ action: 'item_review', id: '08-W2', seenVersion: 2, status: 'approved' })).status).toBe(200)
    expect(item.approved_version).toBe(2)
  })
})

describe('answer review', () => {
  it('lists answers without the browser hash, with separate counts', async () => {
    answer(A)
    answer(A, { skipped: true, participant_text: '' })
    answer(B, { mode: 'C', skill: 'precision' })
    answer(B, { is_demo: true })
    const body = await (await get('contributions')).json()
    expect(JSON.stringify(body)).not.toContain(A)
    expect(body.counts.answers).toBe(2)
    expect(body.counts.skips).toBe(1)
    expect(body.counts.contributors).toBe(2)
    expect(body.counts.bySkillAndMode.precision.C).toBe(1)
  })

  it('refuses a stale approval, and a trainer edit needs a fresh review', async () => {
    const r = answer(A, { review_status: 'pending', approved_version: null })
    r.content_version = 2 // the rep edited after the trainer loaded it
    expect((await post({ action: 'review', id: r.id, seenVersion: 1, status: 'approved' })).status).toBe(409)
    expect((await post({ action: 'review', id: r.id, seenVersion: 2, status: 'approved' })).status).toBe(200)
    expect(r.approved_version).toBe(2)
    await post({ action: 'review', id: r.id, seenVersion: 2, trainer_text: 'دكتور، ممكن توضحلي أكثر؟', labels: ['permission', 'code_switching'] })
    expect(r.review_status).toBe('needs_review')
    expect(r.content_version).toBe(3)
    expect(r.participant_text).toBe('دكتور، ممكن توضحلي؟')
    expect(r.labels).toEqual(['permission', 'code_switching'])
    expect((await post({ action: 'review', id: r.id, seenVersion: 3, labels: ['made_up'] })).status).toBe(400)
  })

  it('rejecting deletes the recording; a play link needs current audio consent', async () => {
    const r = answer(A, { audio_path: 'x.webm', review_status: 'pending' })
    state.storage.set('x.webm', 1)
    expect((await post({ action: 'audio', id: r.id })).status).toBe(200)
    const r2 = answer(B, { audio_path: 'y.webm' })
    expect((await post({ action: 'audio', id: r2.id })).status).toBe(403)
    await post({ action: 'review', id: r.id, seenVersion: 1, status: 'rejected' })
    expect(state.removed).toContain('x.webm')
    expect(r.audio_path).toBe('')
  })
})

describe('exports', () => {
  const exp = async (body: Record<string, unknown>) => (await post({ action: 'export', ...body })).json()

  it('includes only approved, current, non-sensitive, non-duplicate, non-demo answers', async () => {
    const ok = answer(A)
    answer(A, { review_status: 'pending', approved_version: null })
    answer(A, { content_version: 2 }) // stale approval
    answer(A, { sensitive: true })
    answer(A, { duplicate_of: ok.id })
    answer(A, { is_demo: true })
    answer(A, { mode: 'C' }) // other mode
    const out = await exp({ format: 'json', purpose: 'review', mode: 'B' })
    expect(out.count).toBe(1)
    const rows = JSON.parse(out.content)
    expect(rows[0].id).toBe(ok.id)
    expect(['train', 'dev', 'test']).toContain(rows[0].split)
    expect(out.content).not.toContain(A)
  })

  it('training exports need current training consent; one mode per file', async () => {
    answer(A)
    answer(B)
    expect((await exp({ format: 'jsonl', purpose: 'training', mode: 'B' })).count).toBe(1)
    expect((await exp({ format: 'jsonl', purpose: 'review', mode: 'B' })).count).toBe(2)
    state.thinking_participants[0].consent_training = false
    expect((await exp({ format: 'jsonl', purpose: 'training', mode: 'B' })).count).toBe(0)
    expect((await post({ action: 'export', format: 'csv', purpose: 'review' })).status).toBe(400)
  })

  it('withdrawn answers are gone from exports; CSV cells cannot run formulas', async () => {
    answer(A, { participant_text: '=HYPERLINK("http://evil")' })
    const csv = await exp({ format: 'csv', purpose: 'review', mode: 'B' })
    expect(csv.content).toContain(`"'=HYPERLINK(""http://evil"")"`)
    state.thinking_participants = state.thinking_participants.filter(p => p.owner_hash !== A)
    expect((await exp({ format: 'csv', purpose: 'review', mode: 'B' })).count).toBe(0)
  })

  it('audio manifest lists only clips with current audio consent', async () => {
    answer(A, { audio_path: 'a.webm' })
    answer(B, { audio_path: 'b.webm' })
    const out = await exp({ format: 'audio_manifest', purpose: 'review', mode: 'B' })
    expect(out.count).toBe(1)
    expect(out.content).toContain('signed.example/a.webm')
  })
})
