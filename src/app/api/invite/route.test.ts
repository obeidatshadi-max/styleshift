import { afterEach, describe, expect, it, vi } from 'vitest'

// A small fake of the admin client: every chain records its table, method and filters.
const m = vi.hoisted(() => ({
  user: { id: 'u1', email: 'boss@example.com' } as null | { id: string; email: string },
  profile: null as null | { company_id: string | null; role: string; display_name?: string | null },
  updatedRows: [{ id: 'u1' }] as { id: string }[],
  calls: [] as { table: string; op: string; args: unknown[] }[],
}))
vi.mock('@/lib/auth-user', () => ({ getAuthUser: async () => m.user }))
vi.mock('@/lib/supabase-server', () => ({ createClient: async () => ({}) }))
vi.mock('@/lib/supabase-admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      let op = 'select'
      const chain: Record<string, unknown> = {}
      const rec = (name: string) => (...args: unknown[]) => {
        if (['select', 'insert', 'update', 'delete'].includes(name) && op === 'select') op = name
        m.calls.push({ table, op: name, args })
        return chain
      }
      for (const k of ['select', 'insert', 'update', 'delete', 'eq', 'is']) chain[k] = rec(k)
      const result = () => {
        if (table === 'profiles' && op === 'select') return { data: m.profile, error: null }
        if (table === 'profiles' && op === 'update') return { data: m.updatedRows, error: null }
        if (table === 'companies' && op === 'insert') return { data: { id: 'new-co', name: 'New' }, error: null }
        if (table === 'companies' && op === 'select') return { data: { id: 'team-b', name: 'Team B', plan: 'pro' }, error: null }
        return { data: null, error: null }
      }
      chain.single = async () => result()
      chain.maybeSingle = async () => result()
      chain.then = (res: (v: unknown) => unknown) => Promise.resolve(result()).then(res)
      return chain
    },
  }),
}))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: async () => true }))
import { POST } from './route'

afterEach(() => {
  m.user = { id: 'u1', email: 'someone@example.com' }
  m.profile = null
  m.updatedRows = [{ id: 'u1' }]
  m.calls.length = 0
})
const post = () => POST(new Request('http://localhost/api/invite', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'abc' }),
}))
const updated = () => m.calls.some(c => c.table === 'profiles' && c.op === 'update')

describe('POST /api/invite', () => {
  it('keeps the name a solo rep already chose when they join', async () => {
    m.profile = { company_id: null, role: 'rep', display_name: 'Ali Hassan' }
    expect((await post()).status).toBe(200)
    expect(m.calls.find(c => c.table === 'profiles' && c.op === 'update')?.args[0]).toMatchObject({ display_name: 'Ali Hassan' })
  })

  it('names a rep with no name after the email only as a fallback', async () => {
    m.profile = { company_id: null, role: 'rep', display_name: null }
    expect((await post()).status).toBe(200)
    expect(m.calls.find(c => c.table === 'profiles' && c.op === 'update')?.args[0]).toMatchObject({ display_name: 'someone' })
  })

  it('lets an account with no team join as a rep', async () => {
    m.profile = { company_id: null, role: 'rep' }
    const res = await post()
    expect(res.status).toBe(200)
    const upd = m.calls.find(c => c.table === 'profiles' && c.op === 'update')
    expect(upd?.args[0]).toMatchObject({ company_id: 'team-b', role: 'rep' })
    expect(m.calls).toContainEqual({ table: 'profiles', op: 'is', args: ['company_id', null] })
  })

  it('never turns a manager into a rep', async () => {
    m.profile = { company_id: 'team-a', role: 'manager' }
    expect((await post()).status).toBe(409)
    expect(updated()).toBe(false)
  })

  it('does not move a rep out of their team', async () => {
    m.profile = { company_id: 'team-a', role: 'rep' }
    expect((await post()).status).toBe(409)
    expect(updated()).toBe(false)
  })

  it('reports a conflict when the profile joined a team in the meantime', async () => {
    m.profile = { company_id: null, role: 'rep' }
    m.updatedRows = []
    expect((await post()).status).toBe(409)
  })

  it('refuses a signed-out caller', async () => {
    m.user = null
    expect((await post()).status).toBe(401)
  })
})
