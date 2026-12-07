import { beforeAll, describe, expect, it } from 'vitest'
import { createTestDb, type TestDb } from './supabaseTestDb'

/** The product column on workshop_objections after 20261207120000. */
let t: TestDb
beforeAll(async () => { t = await createTestDb() }, 120000)

const insert = (product?: string) => {
  const cols = product === undefined ? '' : ', product'
  const vals = product === undefined ? '' : `, '${product}'`
  return t.db.query<{ product: string }>(
    `insert into public.workshop_objections (style, text_ar, owner_hash${cols}) values ('driver', 'نص', '${'c'.repeat(64)}'${vals}) returning product`)
}

describe('workshop_objections product', () => {
  it('defaults to an empty product', async () => {
    expect((await insert()).rows[0].product).toBe('')
  })
  it('keeps a product name up to 80 characters', async () => {
    expect((await insert('Concor Cor')).rows[0].product).toBe('Concor Cor')
    expect((await insert('x'.repeat(80))).rows[0].product).toHaveLength(80)
  })
  it('rejects a product name over 80 characters', async () => {
    await expect(insert('x'.repeat(81))).rejects.toThrow()
  })
})
