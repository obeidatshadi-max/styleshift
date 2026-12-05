// Only the live voice agent, with the token minted for this call, can store a live call's result (28 Nov review, item 8).
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { signBotToken } from '@/lib/voice-partner-bot-token'

vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: vi.fn(async () => true) }))
vi.mock('@/lib/supabase-server', () => ({ createClient: vi.fn(async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'rep-1' } } }) } })) }))
const store = vi.hoisted(() => ({ sessionState: vi.fn(), recordResolvedSession: vi.fn(async () => 'saved') }))
vi.mock('@/lib/voice-partner-session-store', () => store)
const db = vi.hoisted(() => ({ insert: vi.fn(async (_rows: unknown) => ({ error: null })), eq: vi.fn() }))
vi.mock('@/lib/supabase-admin', () => ({
  createAdminClient: () => ({
    from: () => {
      const q = { select: () => q, eq: (...args: unknown[]) => { db.eq(...args); return q }, single: async () => ({ data: { id: 'd1', style: 'driver', name: 'Dr. Ali' } }), insert: db.insert }
      return q
    },
  }),
}))

import { POST } from './route'

const SECRET = 'test-secret'
const SESSION = '11111111-1111-4111-8111-111111111111'
const token = (claims = { userId: 'rep-1', doctorId: 'd1', sessionId: SESSION }) => signBotToken(claims, SECRET)
const transcript = [{ role: 'doctor', text: 'Why switch?' }, { role: 'rep', text: 'Which outcomes matter to you?' }]
const post = (body: unknown, authorization?: string) => POST(new Request('http://localhost/api/voice-partner/live-transcript', {
  method: 'POST', headers: { 'content-type': 'application/json', ...(authorization ? { authorization } : {}) }, body: JSON.stringify(body),
}))

beforeEach(() => {
  vi.stubEnv('AI_VOICE_PARTNER_LIVE_ENABLED', 'true'); vi.stubEnv('ANTHROPIC_API_KEY', 'k'); vi.stubEnv('VOICE_PARTNER_BOT_TOKEN_SECRET', SECRET)
  store.sessionState.mockResolvedValue({ started: false, resolved: false })
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ content: [{ text: '{"objectionType":"doubt","outcome":"won","clearSteps":["listen"]}' }] })))
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks() })

it('refuses a signed-in browser: only the agent token is accepted', async () => {
  const res = await post({ sessionId: SESSION, transcript })
  expect(res.status).toBe(401)
  expect(store.recordResolvedSession).not.toHaveBeenCalled()
})

it('refuses a token signed with another secret', async () => {
  const forged = signBotToken({ userId: 'rep-1', doctorId: 'd1', sessionId: SESSION }, 'wrong-secret')
  expect((await post({ sessionId: SESSION, transcript }, `Bearer ${forged}`)).status).toBe(401)
})

it('refuses a report for a session other than the one in the token', async () => {
  const res = await post({ sessionId: '22222222-2222-4222-8222-222222222222', transcript }, `Bearer ${token()}`)
  expect(res.status).toBe(400)
  expect(store.recordResolvedSession).not.toHaveBeenCalled()
})

it('stores the judged result for the rep, doctor and session in the token, with the turns', async () => {
  const res = await post({ sessionId: SESSION, transcript, lang: 'en', difficulty: 'realistic' }, `Bearer ${token()}`)
  expect(res.status).toBe(200)
  expect(await res.json()).toMatchObject({ outcome: 'won', saved: true, sessionId: SESSION, turnCount: 1 })
  expect(db.eq).toHaveBeenCalledWith('rep_id', 'rep-1')
  expect(store.recordResolvedSession).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: SESSION, repId: 'rep-1', doctorId: 'd1', outcome: 'won', difficulty: 'realistic' }))
  const rows = db.insert.mock.calls[0][0] as { session_id: string; rep_id: string; role: string }[]
  expect(rows.map(r => [r.session_id, r.rep_id, r.role])).toEqual([[SESSION, 'rep-1', 'doctor'], [SESSION, 'rep-1', 'rep']])
})

it('does not store a second report for the same call', async () => {
  store.sessionState.mockResolvedValue({ started: true, resolved: true })
  const res = await post({ sessionId: SESSION, transcript }, `Bearer ${token()}`)
  expect(res.status).toBe(409)
  expect(db.insert).not.toHaveBeenCalled()
  expect(store.recordResolvedSession).not.toHaveBeenCalled()
})

it('stores nothing when the rep never spoke', async () => {
  const res = await post({ sessionId: SESSION, transcript: [{ role: 'doctor', text: 'Hello?' }] }, `Bearer ${token()}`)
  expect(await res.json()).toMatchObject({ scored: false })
  expect(store.recordResolvedSession).not.toHaveBeenCalled()
})
