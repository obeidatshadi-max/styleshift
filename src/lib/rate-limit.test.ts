import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// A store like Netlify Blobs: conditional writes check the real value, while an eventual read keeps
// returning what it first saw.
const m = vi.hoisted(() => ({
  real: new Map<string, { data: unknown; etag: string }>(), cache: new Map<string, { data: unknown; etag: string } | null>(),
  writes: 0, down: false,
}))
vi.mock('@netlify/blobs', () => ({
  getStore: (input: string | { name: string; consistency?: string }) => {
    const strong = typeof input !== 'string' && input.consistency === 'strong'
    return {
      getWithMetadata: async (key: string) => {
        if (m.down) throw new Error('store down')
        if (strong) return m.real.get(key) ?? null
        if (!m.cache.has(key)) m.cache.set(key, m.real.get(key) ?? null)
        return m.cache.get(key)
      },
      setJSON: async (key: string, data: unknown, o: { onlyIfMatch?: string; onlyIfNew?: boolean }) => {
        m.writes++
        const now = m.real.get(key)
        if (o.onlyIfNew ? now : now?.etag !== o.onlyIfMatch) return { modified: false }
        m.real.set(key, { data, etag: `e${m.writes}` })
        return { modified: true }
      },
    }
  },
}))
import { checkRateLimit } from './rate-limit'

beforeEach(() => { vi.stubEnv('NETLIFY', 'true'); m.real.clear(); m.cache.clear(); m.writes = 0; m.down = false })
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers() })

describe('checkRateLimit', () => {
  it('allows exactly the limit, with one write per check, then blocks', async () => {
    for (let i = 0; i < 8; i++) expect(await checkRateLimit('b', 'k', 8, 600), `try ${i + 1}`).toBe(true)
    expect(m.writes).toBe(8)
    expect(await checkRateLimit('b', 'k', 8, 600)).toBe(false)
    expect(await checkRateLimit('b', 'other', 8, 600)).toBe(true)
  })
  it('starts again when the window has passed', async () => {
    vi.useFakeTimers()
    expect(await checkRateLimit('b', 'k', 1, 600)).toBe(true)
    expect(await checkRateLimit('b', 'k', 1, 600)).toBe(false)
    vi.advanceTimersByTime(601_000)
    expect(await checkRateLimit('b', 'k', 1, 600)).toBe(true)
  })
  it('never lets a burst through past the limit', async () => {
    const r = await Promise.all(Array.from({ length: 20 }, () => checkRateLimit('b', 'k', 3, 600)))
    expect(r.filter(Boolean).length).toBeLessThanOrEqual(3)
  })
  it('blocks on Netlify when the store is down', async () => {
    m.down = true
    expect(await checkRateLimit('b', 'k', 8, 600)).toBe(false)
  })
})
