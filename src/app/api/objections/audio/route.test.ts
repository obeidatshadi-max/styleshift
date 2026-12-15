import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createHash, randomUUID } from 'node:crypto'
vi.mock('@/lib/supabase-admin', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: vi.fn(), clientIp: () => '203.0.113.7' }))
import { createAdminClient } from '@/lib/supabase-admin'
import { checkRateLimit } from '@/lib/rate-limit'
import { POST } from './route'

type Row = Record<string, unknown>
let rows: Row[]
const upload = vi.fn()
const remove = vi.fn()
let failUpdate = false

function fakeDb() {
  return {
    storage: { from: (bucket: string) => ({ upload: (...a: unknown[]) => upload(bucket, ...a), remove: (...a: unknown[]) => remove(bucket, ...a) }) },
    from() {
      let op: 'select' | 'update' = 'select'
      let payload: Row = {}
      const filters: [string, unknown][] = []
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const q: any = {
        select: () => q,
        update: (p: Row) => { op = 'update'; payload = p; return q },
        eq: (c: string, v: unknown) => { filters.push([c, v]); return q },
        run() {
          const hit = rows.filter(r => filters.every(([c, v]) => r[c] === v))
          if (op === 'update') {
            if (failUpdate) return { data: null, error: { message: 'x' } }
            hit.forEach(r => Object.assign(r, payload))
          }
          return { data: hit, error: null }
        },
        then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(q.run()).then(res, rej),
      }
      return q
    },
  }
}

const KEY = randomUUID()
const OTHER = randomUUID()
const hash = (k: string) => createHash('sha256').update(k).digest('hex')
const clip = (bytes = 10, type = 'audio/webm') => new Blob([new Uint8Array(bytes)], { type })
const send = (fields: { id?: string; audio?: Blob; consent?: string }, key: string = KEY) => {
  const form = new FormData()
  if (fields.id) form.append('id', fields.id)
  if (fields.audio) form.append('audio', fields.audio)
  if (fields.consent) form.append('consent', fields.consent)
  return POST(new Request('http://x/api/objections/audio', { method: 'POST', headers: { 'x-board-key': key }, body: form }))
}
const entry = (extra: Row = {}): Row => ({ id: randomUUID(), owner_hash: hash(KEY), audio_path: '', audio_consent_at: null, ...extra })

beforeEach(() => {
  rows = []
  failUpdate = false
  vi.clearAllMocks()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked(createAdminClient).mockReturnValue(fakeDb() as any)
  vi.mocked(checkRateLimit).mockResolvedValue(true)
  upload.mockResolvedValue({ error: null })
  remove.mockResolvedValue({ error: null })
})

describe('/api/objections/audio', () => {
  it('keeps the clip in the private bucket and links it to the entry', async () => {
    const r = entry()
    rows.push(r)
    const res = await send({ id: r.id as string, audio: clip(10, 'audio/mp4'), consent: 'yes' })
    expect(res.status).toBe(200)
    expect(upload).toHaveBeenCalledWith('objection-audio', `${r.id}.mp4`, expect.any(Blob), { contentType: 'audio/mp4', upsert: false })
    expect(r.audio_path).toBe(`${r.id}.mp4`)
    expect(r.audio_consent_at).toBeTruthy()
  })

  it('keeps nothing without consent', async () => {
    const r = entry()
    rows.push(r)
    expect((await send({ id: r.id as string, audio: clip() })).status).toBe(400)
    expect((await send({ id: r.id as string, audio: clip(), consent: 'no' })).status).toBe(400)
    expect(upload).not.toHaveBeenCalled()
  })

  it('only the browser that added the entry can attach a clip', async () => {
    const r = entry()
    rows.push(r)
    expect((await send({ id: r.id as string, audio: clip(), consent: 'yes' }, OTHER)).status).toBe(404)
    expect(upload).not.toHaveBeenCalled()
  })

  it('removes the clip when the rep deletes the entry during the upload', async () => {
    const r = entry()
    rows.push(r)
    upload.mockImplementation(async () => { rows = []; return { error: null } })
    expect((await send({ id: r.id as string, audio: clip(), consent: 'yes' })).status).toBe(500)
    expect(remove).toHaveBeenCalled()
  })

  it('allows one clip per entry', async () => {
    const r = entry({ audio_path: 'old.webm' })
    rows.push(r)
    expect((await send({ id: r.id as string, audio: clip(), consent: 'yes' })).status).toBe(409)
    expect(upload).not.toHaveBeenCalled()
  })

  it('rejects bad keys, ids, empty and oversized clips', async () => {
    const r = entry()
    rows.push(r)
    expect((await send({ id: r.id as string, audio: clip(), consent: 'yes' }, 'short')).status).toBe(400)
    expect((await send({ id: 'nope', audio: clip(), consent: 'yes' })).status).toBe(400)
    expect((await send({ id: r.id as string, audio: clip(0), consent: 'yes' })).status).toBe(400)
    expect((await send({ id: r.id as string, audio: clip(2 * 1024 * 1024 + 1), consent: 'yes' })).status).toBe(413)
    expect(upload).not.toHaveBeenCalled()
  })

  it('rate limits before reading the clip', async () => {
    vi.mocked(checkRateLimit).mockResolvedValue(false)
    expect((await send({ id: randomUUID(), audio: clip(), consent: 'yes' })).status).toBe(429)
    expect(upload).not.toHaveBeenCalled()
  })

  it('removes the uploaded clip if linking it fails', async () => {
    const r = entry()
    rows.push(r)
    failUpdate = true
    expect((await send({ id: r.id as string, audio: clip(), consent: 'yes' })).status).toBe(500)
    expect(remove).toHaveBeenCalledWith('objection-audio', [`${r.id}.webm`])
  })
})
