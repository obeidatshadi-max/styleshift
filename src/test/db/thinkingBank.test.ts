import { beforeAll, describe, expect, it } from 'vitest'
import { createTestDb, type TestDb } from './supabaseTestDb'
import { seedInsertSql } from '@/lib/thinking-seed'

/** The Smart Questions bank tables after 20261219120000, and the re-runnable seed. */
let t: TestDb
beforeAll(async () => { t = await createTestDb() }, 120000)

const OWNER = 'c'.repeat(64)

describe('thinking bank seed', () => {
  it('loads all 104 rows as pending seed rows', async () => {
    await t.asService(seedInsertSql())
    const r = await t.asService<{ n: number; pending: number; seed: number }>(
      `select count(*)::int n, count(*) filter (where review_status = 'pending')::int pending,
              count(*) filter (where provenance = 'seed')::int seed from public.thinking_items`)
    expect(r[0]).toEqual({ n: 104, pending: 104, seed: 104 })
  })

  it('keeps Arabic text and mixed English terms exactly', async () => {
    const r = await t.asService<{ text_ar: string }>(`select text_ar from public.thinking_items where id = '02-W2'`)
    expect(r[0].text_ar).toBe('دكتور، حضرتك جربت هذا الشي على الـPatient؟')
  })

  it('a second seed changes nothing and keeps trainer edits and review states', async () => {
    await t.asService(`update public.thinking_items set trainer_text_ar = 'تعديل المدرب', version = 2,
      review_status = 'approved', approved_version = 2 where id = '01-W2'`)
    await t.asService(seedInsertSql())
    const r = await t.asService<{ n: number }>(`select count(*)::int n from public.thinking_items`)
    expect(r[0].n).toBe(104)
    const row = await t.asService<Record<string, unknown>>(
      `select text_ar, trainer_text_ar, version, review_status from public.thinking_items where id = '01-W2'`)
    expect(row[0]).toEqual({ text_ar: 'دكتور، للزحمة عليك، تكدر تنطيني مثال؟', trainer_text_ar: 'تعديل المدرب', version: 2, review_status: 'approved' })
  })

  it('is closed to the browser roles', async () => {
    // RLS with no policies: the anon role either is refused or sees no rows.
    for (const table of ['thinking_items', 'thinking_participants', 'thinking_contributions']) {
      const rows = await t.asAnon(`select 1 from public.${table} limit 1`).catch(() => [])
      expect(rows, table).toEqual([])
    }
  })
})

describe('thinking contributions checks', () => {
  beforeAll(async () => {
    await t.asService(`insert into public.thinking_participants (owner_hash, consent_text_at) values ('${OWNER}', now())
      on conflict do nothing`)
  })
  const add = (cols: Record<string, string | boolean>) => {
    const all: Record<string, string | boolean> = {
      client_id: crypto.randomUUID(), owner_hash: OWNER, item_id: '01-S', mode: 'C', participant_text: 'نص', ...cols,
    }
    const names = Object.keys(all).join(', ')
    const values = Object.values(all).map(v => (typeof v === 'boolean' ? String(v) : `'${v}'`)).join(', ')
    return t.asService(`insert into public.thinking_contributions (${names}) values (${values}) returning id`)
  }

  it('accepts an answer and a skip', async () => {
    await expect(add({})).resolves.toHaveLength(1)
    await expect(add({ skipped: true, participant_text: '', input_method: 'none' })).resolves.toHaveLength(1)
  })
  it('refuses an empty answer that is not a skip', async () => {
    await expect(add({ participant_text: '' })).rejects.toThrow()
  })
  it('counts read speech only for a voice answer in mode A', async () => {
    await expect(add({ mode: 'A', item_id: '01-W1', input_method: 'voice', is_read_speech: true })).resolves.toHaveLength(1)
    await expect(add({ mode: 'A', item_id: '01-W1', input_method: 'typed', is_read_speech: true })).rejects.toThrow()
    await expect(add({ mode: 'B', item_id: '01-W1', input_method: 'voice', is_read_speech: true })).rejects.toThrow()
  })
  it('refuses the same client id twice for one browser', async () => {
    const client_id = crypto.randomUUID()
    await add({ client_id })
    await expect(add({ client_id })).rejects.toThrow()
  })
  it('refuses an unknown mode, exposure or item', async () => {
    await expect(add({ mode: 'E' })).rejects.toThrow()
    await expect(add({ exposure_item: 'maybe' })).rejects.toThrow()
    await expect(add({ item_id: 'NOPE' })).rejects.toThrow()
  })
  it('deleting the participant deletes every contribution', async () => {
    await t.asService(`delete from public.thinking_participants where owner_hash = '${OWNER}'`)
    const r = await t.asService<{ n: number }>(`select count(*)::int n from public.thinking_contributions where owner_hash = '${OWNER}'`)
    expect(r[0].n).toBe(0)
  })
})
