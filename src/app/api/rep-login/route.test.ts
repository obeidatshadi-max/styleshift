import { afterEach, describe, expect, it, vi } from 'vitest'
const m = vi.hoisted(() => ({ signIn: vi.fn(), limit: vi.fn(async (_b: string, _k: string) => true) }))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: (b: string, k: string) => m.limit(b, k), clientIp: () => '1.1.1.1' }))
vi.mock('@/lib/supabase-server', () => ({ createClient: async () => ({ auth: { signInWithPassword: m.signIn } }) }))
// The database counter is missing here, so these also cover the fallback.
vi.mock('@/lib/supabase-admin', () => ({ createAdminClient: () => { throw new Error('no database') } }))
import { POST } from './route'

afterEach(() => { vi.clearAllMocks(); m.limit.mockImplementation(async () => true) })
const login = (mobile: unknown, pin: unknown = '482913') => POST(new Request('http://localhost/api/rep-login', { method: 'POST', body: JSON.stringify({ mobile, pin }) }))
/** One stored account; every other login is refused the way Supabase refuses it. */
const stored = (number: string) => m.signIn.mockImplementation(async ({ email, password }: { email: string; password: string }) =>
  ({ error: email === `${number}@s.styleshift.rep` && password === '482913' ? null : { status: 400, code: 'invalid_credentials' } }))

describe('POST /api/rep-login', () => {
  it('finds the account however the number is typed', async () => {
    stored('07901234567')
    for (const n of ['07901234567', '0790 123 4567', '7901234567', '+964 790 123 4567', '009647901234567', '+964 0790 123 4567', '٠٧٩٠١٢٣٤٥٦٧', '۰۷۹۰۱۲۳۴۵۶۷'])
      expect((await login(n)).status, n).toBe(200)
  })
  it('accepts the PIN in Arabic digits', async () => {
    stored('07901234567')
    expect((await login('07901234567', '٤٨٢٩١٣')).status).toBe(200)
  })
  it('still opens accounts stored earlier in the 964 form, or exactly as typed', async () => {
    stored('9647901234567')
    expect((await login('07901234567')).status).toBe(200)
    stored('7901234567')
    expect((await login('7901234567')).status).toBe(200)
  })
  it('counts every spelling of one number against one limit, so spelling is no way around it', async () => {
    stored('x')
    for (const n of ['07901234567', '+9647901234567', '٠٧٩٠١٢٣٤٥٦٧']) await login(n)
    expect(new Set(m.limit.mock.calls.map(c => c[1]).filter(k => k !== '1.1.1.1'))).toEqual(new Set(['07901234567']))
  })
  it('a blocked address stops using up other numbers, so it cannot lock reps out', async () => {
    m.limit.mockImplementation(async (_b, k) => k !== '1.1.1.1')
    expect((await login('07901234567')).status).toBe(429)
    expect(m.limit).toHaveBeenCalledTimes(1)
  })
  it('gives one answer for a wrong PIN and an unknown number', async () => {
    stored('07901234567')
    const a = await login('07901234567', '000001'), b = await login('07800000000')
    expect([a.status, b.status]).toEqual([401, 401])
    expect(await a.json()).toEqual(await b.json())
  })
  it('does not call an Auth outage a wrong PIN', async () => {
    m.signIn.mockResolvedValue({ error: { status: 500 } })
    expect((await login('07901234567')).status).toBe(503)
    expect(m.signIn).toHaveBeenCalledTimes(1)
  })
  it('refuses over the limit, and bad input', async () => {
    for (const bad of [undefined, 'abc', '123', '9'.repeat(40)]) expect((await login(bad)).status).toBe(400)
    expect(m.limit).not.toHaveBeenCalled()
    m.limit.mockImplementation(async (_b, k) => k === '1.1.1.1')
    expect((await login('07901234567')).status).toBe(429)
    expect(m.signIn).not.toHaveBeenCalled()
  })
})
