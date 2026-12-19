import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
vi.mock('@/lib/supabase-admin', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: vi.fn(async () => true), clientIp: () => '203.0.113.9' }))
import { createAdminClient } from '@/lib/supabase-admin'
import { CONSENT_VERSION } from '@/lib/thinking-bank'
import { approve, fakeAdmin, newState, seededItems, type FakeState } from '@/test/thinkingFakeDb'
import { GET, POST } from './route'
import { POST as AUDIO } from './audio/route'
import { POST as TRANSCRIBE } from './transcribe/route'

const KEY = 'k'.repeat(40)
let state: FakeState

const get = (stage: string, key = KEY) =>
  GET(new Request(`http://x/api/thinking?stage=${stage}`, { headers: { 'x-board-key': key } }))
const post = (body: Record<string, unknown>, key = KEY) =>
  POST(new Request('http://x/api/thinking', { method: 'POST', headers: { 'x-board-key': key, 'content-type': 'application/json' }, body: JSON.stringify(body) }))
const agree = (audio = false, training = false) => post({ action: 'consent', text: true, audio, training, version: CONSENT_VERSION })
const submit = (extra: Record<string, unknown>) =>
  post({ action: 'submit', clientId: randomUUID(), mode: 'C', itemId: '01-S', text: 'دكتور، شنو تقصد؟', inputMethod: 'typed', exposureItem: 'none', exposureSkill: 'none', ...extra })

beforeEach(() => {
  vi.stubEnv('THINKING_BANK_ENABLED', 'true')
  state = newState()
  state.thinking_items = seededItems()
  // Everything approved except the trainer-only feedback example (it can never reach a participant anyway).
  approve(state, () => true)
  vi.mocked(createAdminClient).mockImplementation(() => fakeAdmin(state) as never)
})
afterEach(() => vi.unstubAllEnvs())

describe('/api/thinking participant', () => {
  it('is off (404) until THINKING_BANK_ENABLED=true', async () => {
    vi.stubEnv('THINKING_BANK_ENABLED', '')
    expect((await get('c')).status).toBe(404)
    expect((await post({ action: 'consent' })).status).toBe(404)
  })

  it('C stage gives only the situations: no hints, references, skill names, labels or sample answers', async () => {
    const res = await get('c')
    const body = await res.json()
    expect(res.status).toBe(200)
    expect(body.items).toHaveLength(10)
    expect(new Set(body.items.map((i: { kind: string }) => i.kind))).toEqual(new Set(['situation', 'extra_scenario']))
    const raw = JSON.stringify(body)
    for (const hidden of ['clarity', 'Clarity', 'الوضوح', 'Driver', 'style_hypothesis', 'sample_answer', 'شنو السؤال اللي تسأله', 'ممكن توضحلي فكرتك'])
      expect(raw).not.toContain(hidden)
  })

  it('does not offer a pending (unapproved) item, or one whose approval went stale', async () => {
    state.thinking_items.find(r => r.id === '02-S')!.review_status = 'pending'
    state.thinking_items.find(r => r.id === '03-S')!.version = 2
    const ids = (await (await get('c')).json()).items.map((i: { id: string }) => i.id)
    expect(ids).not.toContain('02-S')
    expect(ids).not.toContain('03-S')
    await agree()
    expect((await submit({ itemId: '02-S' })).status).toBe(404)
  })

  it('keeps practice locked until the C block is finished or skipped', async () => {
    await agree()
    expect((await get('d')).status).toBe(403)
    expect((await get('ba')).status).toBe(403)
    expect((await submit({ mode: 'B', itemId: '01-W1' })).status).toBe(403)
    expect((await post({ action: 'c_done' })).status).toBe(200)
    const body = await (await get('d')).json()
    const raw = JSON.stringify(body)
    // D does not carry the B/A model sentences.
    expect(body.items.some((i: { kind: string }) => ['worksheet', 'practice', 'alternate'].includes(i.kind))).toBe(false)
    expect(body.items.some((i: { kind: string }) => i.kind === 'context')).toBe(true)
    const ba = await (await get('ba')).json()
    expect(new Set(ba.items.map((i: { kind: string }) => i.kind))).toEqual(new Set(['worksheet', 'practice', 'alternate']))
    expect([...body.items, ...ba.items].some((i: { id: string }) => i.id === '03-FB')).toBe(false)
    for (const hidden of ['Driver', 'Analytical', 'Amiable', 'Expressive', 'Highly deferential', 'sample_answer']) expect(raw).not.toContain(hidden)
  })

  it('needs text consent before saving anything', async () => {
    expect((await submit({})).status).toBe(403)
    expect((await post({ action: 'consent', text: false, audio: false, training: false, version: CONSENT_VERSION })).status).toBe(400)
    expect((await post({ action: 'consent', text: true, audio: false, training: false, version: 'old' })).status).toBe(409)
    await agree()
    expect((await submit({})).status).toBe(200)
  })

  it('a retried submit returns the first row, not a copy', async () => {
    await agree()
    const clientId = randomUUID()
    const a = await (await submit({ clientId })).json()
    const b = await (await submit({ clientId })).json()
    expect(b.duplicate).toBe(true)
    expect(b.contribution.id).toBe(a.contribution.id)
    expect(state.thinking_contributions).toHaveLength(1)
  })

  it('sets the reference on the server and keeps raw speech-to-text apart from the rep edit', async () => {
    await agree()
    await submit({ referenceText: 'forged', rawAsr: 'دكتور شنو تقصد', text: 'دكتور، شنو تقصد تحديداً؟', inputMethod: 'voice_edited' })
    const row = state.thinking_contributions[0]
    expect(row.reference_text).toBe('بصراحة علاجكم مو مثل ما توقعت.')
    expect(row.raw_asr).toBe('دكتور شنو تقصد')
    expect(row.participant_text).toBe('دكتور، شنو تقصد تحديداً؟')
    expect(row.search_text).not.toContain('،')
  })

  it('serves the hint only after an attempt or skip, and the next answer is guided', async () => {
    await agree()
    expect((await post({ action: 'hint', itemId: '03-S' })).status).toBe(403)
    await submit({ itemId: '03-S', skipped: true, text: '' })
    const h = await (await post({ action: 'hint', itemId: '03-S' })).json()
    expect(h.hint.t).toBe('شلون تعرف شنو يقصد بكلمة هواية؟')
    await submit({ itemId: '03-S', guided: true })
    expect(state.thinking_contributions[0].guided).toBe(true)
    expect(state.thinking_contributions[1].skipped).toBe(true)
  })

  it('counts read speech only for a voice answer in mode A', async () => {
    await agree()
    await post({ action: 'c_done' })
    expect((await submit({ mode: 'A', itemId: '01-W1', inputMethod: 'typed' })).status).toBe(400)
    await submit({ mode: 'A', itemId: '01-W1', inputMethod: 'voice' })
    expect(state.thinking_contributions[0].is_read_speech).toBe(true)
    await submit({ mode: 'B', itemId: '01-W1', inputMethod: 'voice' })
    expect(state.thinking_contributions[0].is_read_speech).toBe(false)
  })

  it('D: context plus task, rationale kept apart, register choice only on the clarity base, feminine form', async () => {
    await agree()
    await post({ action: 'c_done' })
    await submit({ mode: 'D', itemId: 'D-BASE', contextId: 'D1', text: 'دكتورة، شنو تقصدين؟', rationale: 'لأن مستعجلة', addressForm: 'f' })
    const row = state.thinking_contributions[0]
    expect(row.reference_text).toBe('الدكتورة مستعجلة وتگلك عندي دقيقة، شنو عندك؟\nالدكتورة گالتلك إن النتيجة مو مثل ما توقّعت. تريد تفهم قصدها.')
    expect(row.rationale).toBe('لأن مستعجلة')
    expect(row.guided).toBe(false)
    await submit({ mode: 'D', itemId: '05-S', contextId: 'D3' })
    expect(state.thinking_contributions[0].guided).toBe(true)
    expect((await submit({ mode: 'D', itemId: 'D-BASE', contextId: 'D2', registerChoice: 'R3', text: '' })).status).toBe(200)
    expect((await submit({ mode: 'D', itemId: '05-S', contextId: 'D2', registerChoice: 'R3' })).status).toBe(400)
    expect((await submit({ mode: 'D', itemId: 'D-BASE', contextId: '05-S' })).status).toBe(404)
  })

  it('an edit to an approved answer sends it back for review', async () => {
    await agree()
    await submit({})
    const row = state.thinking_contributions[0]
    Object.assign(row, { review_status: 'approved', approved_version: 1 })
    const res = await post({ action: 'edit', id: row.id, text: 'دكتور، ممكن توضحلي؟' })
    expect(res.status).toBe(200)
    expect(row.review_status).toBe('needs_review')
    expect(row.content_version).toBe(2)
  })

  it('another browser cannot edit or delete my answer', async () => {
    await agree()
    await submit({})
    const id = state.thinking_contributions[0].id
    expect((await post({ action: 'edit', id, text: 'x' }, 'z'.repeat(40))).status).toBe(404)
    expect((await post({ action: 'delete', id }, 'z'.repeat(40))).status).toBe(404)
    expect(state.thinking_contributions).toHaveLength(1)
  })

  it('withdrawal: audio deletes every kept clip; all deletes everything; training turns consent off', async () => {
    await agree(true, true)
    await submit({ inputMethod: 'voice' })
    const id = String(state.thinking_contributions[0].id)
    const form = new FormData()
    form.append('id', id)
    form.append('audio', new Blob([new Uint8Array(100)], { type: 'audio/webm' }))
    const up = await AUDIO(new Request('http://x/api/thinking/audio', { method: 'POST', headers: { 'x-board-key': KEY }, body: form }))
    expect(up.status).toBe(200)
    expect(state.storage.has(`${id}.webm`)).toBe(true)

    expect((await post({ action: 'withdraw', scope: 'training' })).status).toBe(200)
    expect(state.thinking_participants[0].consent_training).toBe(false)
    expect((await post({ action: 'withdraw', scope: 'audio' })).status).toBe(200)
    expect(state.storage.size).toBe(0)
    expect(state.thinking_participants[0].consent_audio).toBe(false)
    expect(state.thinking_contributions[0].audio_path).toBe('')
    expect((await post({ action: 'withdraw', scope: 'all' })).status).toBe(200)
    expect(state.thinking_participants).toHaveLength(0)
    expect(state.thinking_contributions).toHaveLength(0)
  })

  it('keeps a recording only under the current audio consent', async () => {
    await agree(false)
    await submit({ inputMethod: 'voice' })
    const form = new FormData()
    form.append('id', String(state.thinking_contributions[0].id))
    form.append('audio', new Blob([new Uint8Array(100)], { type: 'audio/webm' }))
    const res = await AUDIO(new Request('http://x/api/thinking/audio', { method: 'POST', headers: { 'x-board-key': KEY }, body: form }))
    expect(res.status).toBe(403)
    expect(state.storage.size).toBe(0)
  })

  it('transcribes only for a browser that agreed', async () => {
    vi.stubEnv('TRANSCRIPTION_ENABLED', 'true')
    vi.stubEnv('OPENAI_API_KEY', 'sk-test')
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ text: 'دكتور شنو تقصد' }), { status: 200 }))
    const send = () => {
      const form = new FormData()
      form.append('audio', new Blob([new Uint8Array(100)], { type: 'audio/webm' }))
      return TRANSCRIBE(new Request('http://x/api/thinking/transcribe', { method: 'POST', headers: { 'x-board-key': KEY }, body: form }))
    }
    expect((await send()).status).toBe(403)
    expect(fetchSpy).not.toHaveBeenCalled()
    await agree()
    const res = await send()
    expect(res.status).toBe(200)
    expect((await res.json()).text).toBe('دكتور شنو تقصد')
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    fetchSpy.mockRestore()
  })
})
