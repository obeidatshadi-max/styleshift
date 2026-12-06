import { beforeAll, describe, expect, it } from 'vitest'
import { createTestDb, type TestDb } from './supabaseTestDb'

/** The kind, real_reason and outcome checks on workshop_objections after 20261206120000. */
let t: TestDb
beforeAll(async () => { t = await createTestDb() }, 120000)

const insert = (cols: Record<string, string>) => {
  const all = { style: 'driver', text_ar: 'نص', owner_hash: 'a'.repeat(64), ...cols }
  const names = Object.keys(all).join(', ')
  const values = Object.values(all).map(v => `'${v}'`).join(', ')
  return t.asService(`insert into public.workshop_objections (${names}) values (${values}) returning kind, real_reason, outcome`)
}

describe('workshop_objections kind, real reason and outcome', () => {
  it('defaults kind to objection, with no reason and no outcome', async () => {
    const r = await t.db.query<{ kind: string; real_reason: string | null; outcome: string | null }>(
      `insert into public.workshop_objections (style, text_ar, owner_hash) values ('driver', 'نص', '${'b'.repeat(64)}') returning kind, real_reason, outcome`)
    expect(r.rows[0]).toEqual({ kind: 'objection', real_reason: null, outcome: null })
  })
  it('accepts the four kinds and the three outcomes', async () => {
    for (const kind of ['objection', 'excuse', 'interest', 'comment']) await expect(insert({ kind })).resolves.toBeDefined()
    for (const outcome of ['yes', 'a_little', 'no']) await expect(insert({ outcome })).resolves.toBeDefined()
  })
  it('rejects an unknown kind or outcome', async () => {
    await expect(insert({ kind: 'brushoff' })).rejects.toThrow()
    await expect(insert({ outcome: 'maybe' })).rejects.toThrow()
  })
  it('allows a real reason only on an excuse', async () => {
    for (const real_reason of ['price', 'no_time', 'other_company', 'no_trust', 'not_sure'])
      await expect(insert({ kind: 'excuse', real_reason })).resolves.toBeDefined()
    await expect(insert({ kind: 'objection', real_reason: 'price' })).rejects.toThrow()
    await expect(insert({ kind: 'excuse', real_reason: 'weather' })).rejects.toThrow()
  })
})
