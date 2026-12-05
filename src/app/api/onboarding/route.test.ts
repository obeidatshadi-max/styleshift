import { afterEach, describe, expect, it, vi } from 'vitest'

// A small fake of the admin client: every chain records its table, method and filters.
const m = vi.hoisted(() => ({
  user: { id: 'u1', email: 'boss@example.com' } as null | { id: string; email: string },
  profile: null as null | { company_id: string | null; role: string },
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
        if (table === 'companies' && op === 'select') return { data: { id: 'old-co', name: 'Old' }, error: null }
        return { data: null, error: null }
      }
      chain.single = async () => result()
      chain.maybeSingle = async () => result()
      chain.then = (res: (v: unknown) => unknown) => Promise.resolve(result()).then(res)
      return chain
    },
  }),
}))
import { POST } from './route'

afterEach(() => {
  m.user = { id: 'u1', email: 'boss@example.com' }
  m.profile = null
  m.updatedRows = [{ id: 'u1' }]
  m.calls.length = 0
})
const post = () => POST(new Request('http://localhost/api/onboarding', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ companyName: 'New' }),
}))
const made = (table: string, op: string) => m.calls.some(c => c.table === table && c.op === op)

describe('POST /api/onboarding', () => {
  it('lets a new account with no team create one and become its manager', async () => {
    m.profile = { company_id: null, role: 'rep' }
    const res = await post()
    expect(res.status).toBe(200)
    expect(made('companies', 'insert')).toBe(true)
    const upd = m.calls.find(c => c.table === 'profiles' && c.op === 'update')
    expect(upd?.args[0]).toMatchObject({ company_id: 'new-co', role: 'manager' })
    // The write itself only lands on a profile that still has no team.
    expect(m.calls).toContainEqual({ table: 'profiles', op: 'is', args: ['company_id', null] })
  })

  it('refuses a rep who already belongs to a team: no new company, no role change', async () => {
    m.profile = { company_id: 'team-a', role: 'rep' }
    const res = await post()
    expect(res.status).toBe(403)
    expect(made('companies', 'insert')).toBe(false)
    expect(made('profiles', 'update')).toBe(false)
  })

  it('returns a manager their existing team instead of making a second one', async () => {
    m.profile = { company_id: 'old-co', role: 'manager' }
    const res = await post()
    expect(res.status).toBe(200)
    expect((await res.json()).company.id).toBe('old-co')
    expect(made('companies', 'insert')).toBe(false)
    expect(made('profiles', 'update')).toBe(false)
  })

  it('removes the new company again if the profile joined a team in the meantime', async () => {
    m.profile = { company_id: null, role: 'rep' }
    m.updatedRows = []
    const res = await post()
    expect(res.status).toBe(403)
    expect(made('companies', 'delete')).toBe(true)
  })

  it('refuses when the profile row is missing, without creating a company', async () => {
    m.profile = null
    expect((await post()).status).toBe(409)
    expect(made('companies', 'insert')).toBe(false)
  })

  it('refuses a signed-out caller', async () => {
    m.user = null
    expect((await post()).status).toBe(401)
  })
})
