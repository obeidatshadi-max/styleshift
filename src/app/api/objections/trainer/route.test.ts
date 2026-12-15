import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
vi.mock('@/lib/supabase-admin', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: vi.fn(), clientIp: () => '203.0.113.7' }))
import { createAdminClient } from '@/lib/supabase-admin'
import { checkRateLimit } from '@/lib/rate-limit'
import { GET, POST } from './route'

type Row = Record<string, unknown>
let rows: Row[]

/** Just the query-builder calls the route makes, over an in-memory table. */
const remove = vi.fn()
const createSignedUrl = vi.fn()
function fakeDb() {
  return {
    storage: { from: () => ({ remove, createSignedUrl }) },
    from() {
      let op: 'select' | 'update' = 'select'
      let payload: Row = {}
      const filters: [string, unknown][] = []
      let cols: string[] | null = null
      const pick = (list: Row[]) => (cols ? list.map(r => Object.fromEntries(cols!.map(c => [c, r[c]]))) : list)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const q: any = {
        select: (c?: string) => { if (c) cols = c.split(',').map(x => x.trim()); return q },
        order: () => q,
        limit: () => q,
        update: (p: Row) => { op = 'update'; payload = p; return q },
        eq: (c: string, v: unknown) => { filters.push([c, v]); return q },
        is: (c: string, v: unknown) => { filters.push([c, v]); return q },
        run() {
          const hit = rows.filter(r => filters.every(([c, v]) => r[c] === v))
          if (op === 'update') hit.forEach(r => Object.assign(r, payload))
          return { data: pick(hit), error: null }
        },
        then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(q.run()).then(res, rej),
      }
      return q
    },
  }
}

const KEY = 'trainer-secret-key-0123456789'
const row = (extra: Row = {}): Row => ({
  id: randomUUID(), style: 'driver', kind: 'objection', real_reason: null, outcome: null,
  text_ar: 'غالي', context: '', rebuttal: 'رد', code_switch: false, realism: 0,
  created_at: new Date().toISOString(), owner_hash: 'secret-owner-hash', review_status: 'pending',
  trainer_realism: null, trainer_note: '', reviewed_at: null, audio_path: '', ...extra,
})

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const get = async (key: string | null = KEY): Promise<{ status: number; json: any }> => {
  const res = await GET(new Request('http://x/api/objections/trainer', { headers: key ? { 'x-trainer-key': key } : {} }))
  return { status: res.status, json: await res.json() }
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const review = async (body: Row, key: string = KEY): Promise<{ status: number; json: any }> => {
  const res = await POST(new Request('http://x/api/objections/trainer', {
    method: 'POST', headers: { 'x-trainer-key': key }, body: JSON.stringify({ action: 'review', ...body }),
  }))
  return { status: res.status, json: await res.json() }
}

beforeEach(() => {
  rows = []
  vi.clearAllMocks()
  vi.stubEnv('OBJECTIONS_TRAINER_KEY', KEY)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked(createAdminClient).mockReturnValue(fakeDb() as any)
  vi.mocked(checkRateLimit).mockResolvedValue(true)
  remove.mockResolvedValue({ error: null })
  createSignedUrl.mockResolvedValue({ data: { signedUrl: 'https://signed/x' }, error: null })
})
afterEach(() => vi.unstubAllEnvs())

describe('/api/objections/trainer', () => {
  it('is off (404) when no trainer key is configured', async () => {
    vi.stubEnv('OBJECTIONS_TRAINER_KEY', '')
    expect((await get()).status).toBe(404)
    vi.stubEnv('OBJECTIONS_TRAINER_KEY', 'short')
    expect((await get()).status).toBe(404)
  })

  it('rejects a missing or wrong key', async () => {
    expect((await get(null)).status).toBe(401)
    expect((await get('wrong-key-wrong-key-wrong')).status).toBe(401)
  })

  it('stops after too many requests', async () => {
    vi.mocked(checkRateLimit).mockResolvedValue(false)
    expect((await get()).status).toBe(429)
  })

  it('shows every browser\'s entries but never the owner hash', async () => {
    rows.push(row({ owner_hash: 'a' }), row({ owner_hash: 'b' }))
    const { status, json } = await get()
    expect(status).toBe(200)
    expect(json.objections).toHaveLength(2)
    expect(JSON.stringify(json)).not.toContain('owner_hash')
    expect(json.objections[0].rebuttal).toBe('رد')
  })

  it('approves, re-tags, fixes text, rates and notes in one save', async () => {
    const r = row()
    rows.push(r)
    const { status, json } = await review({
      id: r.id, status: 'approved', style: 'analytical', text_ar: '  وين الدراسة؟ ', trainer_realism: 4, trainer_note: 'good',
    })
    expect(status).toBe(200)
    expect(json.objection).toMatchObject({
      review_status: 'approved', style: 'analytical', text_ar: 'وين الدراسة؟', trainer_realism: 4, trainer_note: 'good',
    })
    expect(r.reviewed_at).toBeTruthy()
  })

  it('returns the product and lets the trainer fix it', async () => {
    const r = row({ product: 'concor' })
    rows.push(r)
    expect((await get()).json.objections[0].product).toBe('concor')
    const { status, json } = await review({ id: r.id, product: '  Concor  Cor ' })
    expect(status).toBe(200)
    expect(json.objection.product).toBe('Concor Cor')
  })

  it('refuses a product that is too long or not text, without saving', async () => {
    const r = row({ product: 'Concor' })
    rows.push(r)
    expect((await review({ id: r.id, product: 'x'.repeat(81) })).status).toBe(400)
    expect((await review({ id: r.id, product: 5 })).status).toBe(400)
    expect(r.product).toBe('Concor')
  })

  it('returns kind, real reason and outcome', async () => {
    rows.push(row({ kind: 'excuse', real_reason: 'price', outcome: 'yes' }))
    expect((await get()).json.objections[0]).toMatchObject({ kind: 'excuse', real_reason: 'price', outcome: 'yes' })
  })

  it('changes the kind, and clears the real reason when it is no longer an excuse', async () => {
    const r = row({ kind: 'excuse', real_reason: 'no_time' })
    rows.push(r)
    expect((await review({ id: r.id, kind: 'excuse' })).json.objection).toMatchObject({ kind: 'excuse', real_reason: 'no_time' })
    const { status, json } = await review({ id: r.id, kind: 'interest' })
    expect(status).toBe(200)
    expect(json.objection).toMatchObject({ kind: 'interest', real_reason: null })
  })

  it('refuses an unknown kind', async () => {
    const r = row()
    rows.push(r)
    expect((await review({ id: r.id, kind: 'brushoff' })).status).toBe(400)
    expect(r.kind).toBe('objection')
  })

  it('can clear the realism rating', async () => {
    const r = row({ trainer_realism: 3 })
    rows.push(r)
    expect((await review({ id: r.id, trainer_realism: null })).status).toBe(200)
    expect(r.trainer_realism).toBeNull()
  })

  it('rejects bad values without saving', async () => {
    const r = row()
    rows.push(r)
    for (const bad of [
      { status: 'maybe' }, { style: 'boss' }, { text_ar: '   ' }, { text_ar: 'x'.repeat(501) },
      { trainer_realism: 6 }, { trainer_realism: 2.5 }, { trainer_note: 5 }, {},
    ]) expect((await review({ id: r.id, ...bad })).status).toBe(400)
    expect(r.review_status).toBe('pending')
    expect(r.reviewed_at).toBeNull()
  })

  it('needs a valid id and the review action', async () => {
    expect((await review({ id: 'nope', status: 'approved' })).status).toBe(400)
    expect((await review({ id: randomUUID(), status: 'approved' })).status).toBe(404)
    const res = await POST(new Request('http://x/api/objections/trainer', {
      method: 'POST', headers: { 'x-trainer-key': KEY }, body: JSON.stringify({ action: 'delete', id: randomUUID() }),
    }))
    expect(res.status).toBe(400)
  })

  it('does not let a wrong key change anything', async () => {
    const r = row()
    rows.push(r)
    expect((await review({ id: r.id, status: 'approved' }, 'wrong-key-wrong-key-wrong')).status).toBe(401)
    expect(r.review_status).toBe('pending')
  })
})

describe('/api/objections/trainer recordings', () => {
  const post = async (body: Row, key: string = KEY) => {
    const res = await POST(new Request('http://x/api/objections/trainer', { method: 'POST', headers: { 'x-trainer-key': key }, body: JSON.stringify(body) }))
    return { status: res.status, json: await res.json() }
  }

  it('gives the trainer a short-lived play link', async () => {
    const r = row({ audio_path: 'a.webm' })
    rows.push(r)
    const { status, json } = await post({ action: 'audio', id: r.id })
    expect(status).toBe(200)
    expect(json.url).toBe('https://signed/x')
    expect(createSignedUrl).toHaveBeenCalledWith('a.webm', 600)
  })

  it('says when an entry has no recording, and needs the key', async () => {
    const r = row()
    rows.push(r)
    expect((await post({ action: 'audio', id: r.id })).status).toBe(404)
    expect((await post({ action: 'audio', id: r.id }, 'wrong-key-wrong-key-wrong')).status).toBe(401)
    expect(createSignedUrl).not.toHaveBeenCalled()
  })

  it('deletes the recording when the entry is rejected', async () => {
    const r = row({ audio_path: 'a.webm' })
    rows.push(r)
    const { json } = await review({ id: r.id, status: 'rejected' })
    expect(remove).toHaveBeenCalledWith(['a.webm'])
    expect(json.objection.audio_path).toBe('')
    expect(r.audio_path).toBe('')
  })

  it('keeps the recording when the entry is approved', async () => {
    const r = row({ audio_path: 'a.webm' })
    rows.push(r)
    await review({ id: r.id, status: 'approved' })
    expect(remove).not.toHaveBeenCalled()
    expect(r.audio_path).toBe('a.webm')
  })
})

describe('trainer corrects the real reason', () => {
  it('saves a reason on a false objection and clears it', async () => {
    const r = row({ kind: 'excuse' }); rows = [r]
    expect((await review({ id: r.id, kind: 'excuse', real_reason: 'price' })).json.objection.real_reason).toBe('price')
    expect((await review({ id: r.id, kind: 'excuse', real_reason: null })).json.objection.real_reason).toBeNull()
  })
  it('refuses an unknown reason, or a reason without a false objection', async () => {
    const r = row(); rows = [r]
    expect((await review({ id: r.id, kind: 'excuse', real_reason: 'weather' })).status).toBe(400)
    expect((await review({ id: r.id, real_reason: 'price' })).status).toBe(400)
    expect((await review({ id: r.id, kind: 'objection', real_reason: 'price' })).status).toBe(400)
    expect(r.real_reason).toBeNull()
  })
})

describe('saving only over what the trainer saw', () => {
  const seen = { text_ar: 'غالي', product: '', style: 'driver', kind: 'objection', real_reason: null, context: '', rebuttal: 'رد', outcome: null, code_switch: false }
  it('approves when the rep fields are unchanged', async () => {
    const r = row({ product: '' }); rows = [r]
    expect((await review({ id: r.id, status: 'approved', text_ar: 'غالي كلش', seen })).status).toBe(200)
    expect(r).toMatchObject({ review_status: 'approved', text_ar: 'غالي كلش' })
  })
  it('saves nothing and returns the new version when the rep changed anything', async () => {
    for (const change of [{ text_ar: 'والله غالي' }, { kind: 'excuse', real_reason: 'price' }, { product: 'Concor' }, { rebuttal: 'جديد' }, { outcome: 'yes' }, { code_switch: true }]) {
      const r = row({ product: '', ...change }); rows = [r]
      const { status, json } = await review({ id: r.id, status: 'approved', text_ar: 'نص المدرب', seen })
      expect(status).toBe(409)
      expect(json.objection).toMatchObject(change)
      expect(r).toMatchObject({ review_status: 'pending', ...change })
      expect(r.text_ar).not.toBe('نص المدرب')
    }
  })
  it('refuses a malformed seen value', async () => {
    const r = row(); rows = [r]
    expect((await review({ id: r.id, status: 'approved', seen: {} })).status).toBe(400)
  })
})
