import { readFileSync } from 'node:fs'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createTestDb, type TestDb } from './supabaseTestDb'

/** The sign-in try counter after 20261215120000, on a real Postgres. */
let t: TestDb
beforeAll(async () => { t = await createTestDb() }, 120000)
beforeEach(async () => { await t.db.exec('delete from public.auth_rate_limits') })

const sql = (keys: string[], limits: number[]) => `select public.check_auth_rate_limits(array[${keys.map(k => `'${k}'`)}]::text[], array[${limits}]::integer[], 600) as ok`
const check = async (keys: string[], limits: number[]) => (await t.asService<{ ok: boolean }>(sql(keys, limits)))[0].ok
const count = async (key: string) => (await t.asService<{ count: number }>(`select count from public.auth_rate_limits where key = '${key}'`))[0]?.count ?? 0

describe('check_auth_rate_limits', () => {
  it('allows exactly the limit, then blocks without counting on', async () => {
    for (let i = 0; i < 8; i++) expect(await check(['ip:a', 'num:1'], [30, 8]), `try ${i + 1}`).toBe(true)
    expect(await check(['ip:a', 'num:1'], [30, 8])).toBe(false)
    expect(await count('num:1')).toBe(8)
    expect(await check(['ip:a', 'num:2'], [30, 8])).toBe(true)
  })
  it('a blocked connection does not use up numbers', async () => {
    expect(await check(['ip:a', 'num:1'], [1, 8])).toBe(true)
    expect(await check(['ip:a', 'num:2'], [1, 8])).toBe(false)
    expect(await count('num:2')).toBe(0)
  })
  it('starts again when the window has passed', async () => {
    expect(await check(['num:1'], [1])).toBe(true)
    expect(await check(['num:1'], [1])).toBe(false)
    await t.db.exec(`update public.auth_rate_limits set reset_at = now() - interval '1 second'`)
    expect(await check(['num:1'], [1])).toBe(true)
    expect(await check(['num:1'], [1])).toBe(false)
  })
  it('removes old rows and keeps current ones', async () => {
    await t.db.exec(`insert into public.auth_rate_limits values ('old', 1, now() - interval '2 hours'), ('now', 1, now() + interval '5 minutes')`)
    for (let i = 0; i < 600; i++) await t.db.query(sql([`n${i}`], [1]))
    expect([await count('old'), await count('now')]).toEqual([0, 1])
  })
  it('refuses bad arguments instead of letting the try through', async () => {
    await expect(t.db.query(sql(['a', 'b'], [1]))).rejects.toThrow(/bad arguments/)
    await expect(t.db.query(`select public.check_auth_rate_limits(array[]::text[], array[]::integer[], 600)`)).rejects.toThrow(/bad arguments/)
  })
  it('cannot be read, changed or called by visitors or signed-in users', async () => {
    const user = '00000000-0000-4000-8000-000000000001'
    for (const q of [sql(['a'], [1]), 'select * from public.auth_rate_limits', 'delete from public.auth_rate_limits']) {
      await expect(t.asAnon(q), q).rejects.toThrow(/permission denied/)
      await expect(t.asUser(user, q), q).rejects.toThrow(/permission denied/)
    }
  })
  it('can be run twice', async () => {
    await t.db.exec(readFileSync('supabase/migrations/20261215120000_auth_rate_limits.sql', 'utf8'))
    expect(await check(['a'], [1])).toBe(true)
  })
})
