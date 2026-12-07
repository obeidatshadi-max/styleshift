import { beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
vi.mock('@/lib/supabase-admin', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: vi.fn(), clientIp: () => '203.0.113.7' }))
import { createAdminClient } from '@/lib/supabase-admin'
import { checkRateLimit } from '@/lib/rate-limit'
import { GET, POST } from './route'

type Row = Record<string, unknown>
let rows: Row[]

/** Just the query-builder calls the route makes, over an in-memory table. */
function fakeDb() {
  return {
    from() {
      let op: 'select' | 'insert' | 'update' = 'select'
      let payload: Row = {}
      const filters: [string, unknown][] = []
      let limit = Infinity
      let cols: string[] | null = null
      const pick = (list: Row[]) => (cols ? list.map(r => Object.fromEntries(cols!.map(c => [c, r[c]]))) : list)
      const match = () => rows.filter(r => filters.every(([c, v]) => r[c] === v))
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const q: any = {
        select: (c?: string) => { if (c) cols = c.split(',').map(x => x.trim()); return q },
        order: () => q,
        limit: (n: number) => { limit = n; return q },
        insert: (p: Row) => { op = 'insert'; payload = p; return q },
        update: (p: Row) => { op = 'update'; payload = p; return q },
        eq: (c: string, v: unknown) => { filters.push([c, v]); return q },
        single: () => Promise.resolve(q.run()).then((r: { data: Row[] }) => ({ data: r.data[0], error: null })),
        run() {
          if (op === 'insert') {
            const row = { id: randomUUID(), realism: 0, created_at: new Date().toISOString(), ...payload }
            rows.unshift(row)
            return { data: pick([row]), error: null }
          }
          if (op === 'update') {
            const hit = match()
            hit.forEach(r => Object.assign(r, payload))
            return { data: pick(hit), error: null }
          }
          return { data: pick(match().slice(0, limit)), error: null }
        },
        then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(q.run()).then(res, rej),
      }
      return q
    },
  }
}

const ALICE = randomUUID()
const BOB = randomUUID()
const headers = (key?: string): Record<string, string> => (key ? { 'x-board-key': key } : {})

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const post = async (body: unknown, key: string | undefined = ALICE): Promise<{ status: number; json: any }> => {
  const res = await POST(new Request('http://x/api/objections', { method: 'POST', headers: headers(key), body: JSON.stringify(body) }))
  return { status: res.status, json: await res.json() }
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const list = async (key?: string): Promise<{ status: number; json: any; res: Response }> => {
  const res = await GET(new Request('http://x/api/objections', { headers: headers(key) }))
  return { status: res.status, json: await res.json(), res }
}
const add = (extra: Row = {}, key: string = ALICE) =>
  post({ action: 'add', style: 'driver', text_ar: 'هذا الدواء غالي', ...extra }, key)

beforeEach(() => {
  rows = []
  vi.clearAllMocks()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked(createAdminClient).mockReturnValue(fakeDb() as any)
  vi.mocked(checkRateLimit).mockResolvedValue(true)
})

describe('/api/objections product', () => {
  it('saves the product, trimmed with inner spaces collapsed, and returns it', async () => {
    const { status, json } = await add({ product: '  Concor   Cor ' })
    expect(status).toBe(200)
    expect(json.objection.product).toBe('Concor Cor')
    expect(rows[0].product).toBe('Concor Cor')
    expect((await list(ALICE)).json.objections[0].product).toBe('Concor Cor')
  })
  it('saves an empty product when an older page sends none', async () => {
    await add()
    expect(rows[0].product).toBe('')
  })
  it('refuses a product name over 80 characters without saving', async () => {
    const { status } = await add({ product: 'x'.repeat(81) })
    expect(status).toBe(400)
    expect(rows).toHaveLength(0)
  })
  it('ignores a product that is not text', async () => {
    await add({ product: 42 })
    expect(rows[0].product).toBe('')
  })
})

describe('/api/objections', () => {
  it('shows each browser only its own entries, newest first', async () => {
    await add({ text_ar: 'أول' })
    await add({ text_ar: 'ثاني' })
    await add({ text_ar: 'مال بوب' }, BOB)
    const alice = await list(ALICE)
    expect(alice.res.headers.get('Cache-Control')).toBe('no-store')
    expect(alice.json.objections.map((o: Row) => o.text_ar)).toEqual(['ثاني', 'أول'])
    expect((await list(BOB)).json.objections.map((o: Row) => o.text_ar)).toEqual(['مال بوب'])
    expect((await list(randomUUID())).json.objections).toEqual([])
  })

  it('stores a hash of the key, never the key, and never returns it', async () => {
    const { json } = await add()
    expect(rows[0].owner_hash).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(rows)).not.toContain(ALICE)
    expect(json.objection).not.toHaveProperty('owner_hash')
  })

  it('refuses requests with a missing or malformed key', async () => {
    expect((await list()).status).toBe(400)
    expect((await list('short')).status).toBe(400)
    expect((await add({}, '')).status).toBe(400)
    expect((await add({}, 'x'.repeat(31))).status).toBe(400)
    expect(rows).toHaveLength(0)
  })

  it('adds an objection, trimming fields', async () => {
    const { status, json } = await add({ context: '  cardiology ', codeSwitch: true })
    expect(status).toBe(200)
    expect(json.objection).toMatchObject({ style: 'driver', context: 'cardiology', code_switch: true, realism: 0 })
  })

  it('accepts "unverified" when the rep is not sure of the style', async () => {
    const { status, json } = await add({ style: 'unverified' })
    expect(status).toBe(200)
    expect(json.objection).toMatchObject({ style: 'unverified' })
  })

  it('validates style, text and lengths', async () => {
    expect((await add({ style: 'boss' })).status).toBe(400)
    expect((await add({ text_ar: '   ' })).status).toBe(400)
    expect((await add({ text_ar: 'x'.repeat(501) })).status).toBe(400)
    expect((await add({ context: 'x'.repeat(121) })).status).toBe(400)
    expect((await post('not an object')).status).toBe(400)
    expect((await post({ action: 'drop' })).status).toBe(400)
  })

  it('saves an entry without a kind (an older page) as an objection, with no reason or outcome', async () => {
    const { status, json } = await add()
    expect(status).toBe(200)
    expect(json.objection).toMatchObject({ kind: 'objection', real_reason: null, outcome: null })
  })

  it('saves the kind, the real reason behind an excuse, and whether the reply worked', async () => {
    const { status, json } = await add({ kind: 'excuse', realReason: 'no_trust', rebuttal: 'Offered a sample', outcome: 'a_little' })
    expect(status).toBe(200)
    expect(json.objection).toMatchObject({ kind: 'excuse', real_reason: 'no_trust', outcome: 'a_little' })
    for (const kind of ['interest', 'comment']) expect((await add({ kind })).json.objection.kind).toBe(kind)
  })

  it('drops a real reason unless the kind is excuse, and an outcome without a reply', async () => {
    const a = await add({ kind: 'objection', realReason: 'price', outcome: 'yes' })
    expect(a.status).toBe(200)
    expect(a.json.objection).toMatchObject({ real_reason: null, outcome: null })
    const b = await add({ kind: 'interest', rebuttal: '   ', outcome: 'no' })
    expect(b.json.objection.outcome).toBeNull()
  })

  it('refuses an unknown kind, real reason or outcome', async () => {
    expect((await add({ kind: 'brushoff' })).status).toBe(400)
    expect((await add({ kind: 'excuse', realReason: 'weather' })).status).toBe(400)
    expect((await add({ rebuttal: 'x', outcome: 'maybe' })).status).toBe(400)
    expect(rows).toHaveLength(0)
  })

  it('returns kind, real reason and outcome on the board', async () => {
    await add({ kind: 'excuse', realReason: 'price', rebuttal: 'x', outcome: 'yes' })
    expect((await list(ALICE)).json.objections[0]).toMatchObject({ kind: 'excuse', real_reason: 'price', outcome: 'yes' })
  })

  it('rates 1 to 5 stars on your own entry only', async () => {
    const id = (await add()).json.objection.id
    expect((await post({ action: 'rate', id, realism: 4 })).status).toBe(200)
    expect(rows[0].realism).toBe(4)
    expect((await post({ action: 'rate', id, realism: 1 }, BOB)).status).toBe(404)
    expect(rows[0].realism).toBe(4)
    expect((await post({ action: 'rate', id, realism: 6 })).status).toBe(400)
    expect((await post({ action: 'rate', id, realism: 2.5 })).status).toBe(400)
    expect((await post({ action: 'rate', id: 'x', realism: 3 })).status).toBe(400)
    expect((await post({ action: 'rate', id: randomUUID(), realism: 3 })).status).toBe(404)
  })

  it('rate limits writes', async () => {
    vi.mocked(checkRateLimit).mockResolvedValue(false)
    expect((await add()).status).toBe(429)
    expect(rows).toHaveLength(0)
  })
})
