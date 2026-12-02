import { beforeAll, describe, expect, it } from 'vitest'
import { createTestDb, type TestDb } from './supabaseTestDb'

/** The style check on workshop_objections after 20261202120000: "unverified" is allowed, anything else outside the four styles is not. */
let t: TestDb
beforeAll(async () => { t = await createTestDb() }, 120000)

const insert = (style: string) =>
  t.asService(`insert into public.workshop_objections (style, text_ar, owner_hash) values ('${style}', 'نص', '${'a'.repeat(64)}')`)

describe('workshop_objections style check', () => {
  it('accepts the four styles and unverified', async () => {
    for (const s of ['driver', 'expressive', 'amiable', 'analytical', 'unverified']) await expect(insert(s)).resolves.toBeDefined()
  })
  it('rejects any other value', async () => {
    await expect(insert('boss')).rejects.toThrow()
  })
  it('leaves exactly one style check on the table', async () => {
    const r = await t.db.query<{ n: number }>(
      `select count(*)::int as n from pg_constraint where conrelid = 'public.workshop_objections'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%style%'`)
    expect(r.rows[0].n).toBe(1)
  })
})
