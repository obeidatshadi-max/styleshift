import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createTestDb, type TestDb } from './supabaseTestDb'
import {
  TABLE_FINGERPRINT_SQL, FUNCTION_FINGERPRINT_SQL, parseTableFingerprint, parseFunctionFingerprint, diffTableFingerprints,
} from './catalogFingerprint'

/**
 * Production schema baseline (docs/security/schema-baseline.md).
 *
 * A database built from supabase/migrations is compared with a read-only snapshot of production taken on
 * 2026-11-06. The comparison must show EXACTLY the differences listed below and nothing else: new drift fails the
 * test, and so does a listed difference that has been fixed (then re-capture the snapshot and shorten the list).
 */
const BASELINE_DIR = join(process.cwd(), 'supabase', 'baseline')
const MIGRATIONS_DIR = join(process.cwd(), 'supabase', 'migrations')
const snapshot = JSON.parse(readFileSync(join(BASELINE_DIR, 'production-2026-11-06.json'), 'utf8')) as {
  tables: string; functions: string; history: string[]
}
const map = JSON.parse(readFileSync(join(BASELINE_DIR, 'migration-history-map.json'), 'utf8')) as {
  files: Record<string, { status: string; prod?: string; note?: string }>; prodOnly: Record<string, string>
}

/** Differences from production that are known and waiting for the owner to run a file in the SQL editor. */
// Empty since the owner applied 030_ai_doctor_realtime_timing and 20261106150000_sessions_manager_read_fix on
// 2026-11-06, and 20261112120000_voice_partner_sessions_server_only_insert on 2026-11-12, and the snapshot was re-captured. Add an entry here only for a difference waiting on the owner.
// The 2026-11-27 server-scoring migrations (20261127120000 and 20261127130000) were applied the same day and
// the affected tables and functions re-captured, so both lists are empty again.
// workshop_objections (Iraqi Objection Bank): 20261127140000 is applied but the snapshot is not re-captured yet,
// and 20261127150000 (owner_hash) waits for the owner to run it in the SQL editor.
// key_message_attempts.spoken: 20261205120000 applied 2026-12-05, snapshot not re-captured yet.
// thinking_* (Smart Questions bank): 20261219120000 waits for the owner to run it.
const KNOWN_TABLE_DRIFT: { table: string; parts: string[] }[] = [
  { table: 'auth_rate_limits', parts: ['missing on the right'] },
  { table: 'key_message_attempts', parts: ['columns'] },
  { table: 'thinking_contributions', parts: ['missing on the right'] },
  { table: 'thinking_items', parts: ['missing on the right'] },
  { table: 'thinking_participants', parts: ['missing on the right'] },
  { table: 'workshop_objections', parts: ['missing on the right'] },
]
const KNOWN_FUNCTION_DRIFT: string[] = ['check_auth_rate_limits(p_keys text[], p_limits integer[], p_window_sec integer)']

describe('schema baseline: files vs production snapshot', () => {
  let t: TestDb
  beforeAll(async () => { t = await createTestDb() }, 120000)

  it('every migration file applies to an empty database', () => {
    expect(t.migrations.filter(m => !m.ok)).toEqual([])
  })

  it('tables match production except for the known, owner-pending differences', async () => {
    const repo = parseTableFingerprint((await t.asService<{ fp: string }>(TABLE_FINGERPRINT_SQL))[0].fp)
    expect(diffTableFingerprints(repo, parseTableFingerprint(snapshot.tables))).toEqual(KNOWN_TABLE_DRIFT)
  })

  it('functions match production except for the known, owner-pending differences', async () => {
    const repo = parseFunctionFingerprint((await t.asService<{ fp: string }>(FUNCTION_FINGERPRINT_SQL))[0].fp)
    const prod = parseFunctionFingerprint(snapshot.functions)
    const names = [...new Set([...Object.keys(repo), ...Object.keys(prod)])].sort()
    const differing = names.filter(n => JSON.stringify(repo[n]) !== JSON.stringify(prod[n]))
    expect(differing).toEqual(KNOWN_FUNCTION_DRIFT)
  })

  it('the three tables production had without a migration are now created by a file', () => {
    const baseline = readFileSync(join(MIGRATIONS_DIR, '003a_production_baseline_gap.sql'), 'utf8')
    for (const name of ['doctors', 'doctor_visits', 'daily_challenges']) {
      expect(baseline).toContain(`create table if not exists public.${name}`)
    }
  })
})

describe('migration history map', () => {
  const files = readdirSync(MIGRATIONS_DIR).filter(f => f.endsWith('.sql')).sort()
  const inMap = Object.keys(map.files).sort()

  it('lists every migration file, and nothing that is not a file', () => {
    expect(inMap).toEqual(files)
  })

  it('each file has a status, and recorded ones name the production entry', () => {
    for (const [file, e] of Object.entries(map.files)) {
      expect(['recorded', 'unrecorded', 'baseline', 'not-applied'], file).toContain(e.status)
      if (e.status === 'recorded') expect(e.prod, file).toBeTruthy()
      if (e.status === 'unrecorded' || e.status === 'not-applied') expect(e.note, file).toBeTruthy()
    }
  })

  it('accounts for every production history entry exactly once, and invents none', () => {
    const claimed = Object.values(map.files).flatMap(e => (e.prod ? e.prod.split('; ') : [])).concat(Object.keys(map.prodOnly))
    // The same entry may be claimed by two files that share it (e.g. fix_rls_recursion); the sets must still agree.
    expect([...new Set(claimed)].sort()).toEqual([...snapshot.history].sort())
  })

  it('no file marked recorded or unrecorded is a migration that changes production state without being applied', () => {
    const notApplied = Object.entries(map.files).filter(([, e]) => e.status === 'not-applied').map(([f]) => f)
    // validation migration applied 2026-11-06; server-only insert applied 2026-11-12.
    // Server scoring functions and lock applied 2026-11-27.
    // Objection Bank trainer review fields: waiting for the owner (2026-12-01). Unverified style: waiting (2026-12-02). Kind/real reason/outcome: applied by the owner 2026-12-06.
    // Product: applied by the owner 2026-12-07.
    // Sign-in try counter: applied by the owner 2026-12-15.
    // Smart Questions bank (thinking_*): waiting for the owner (2026-12-19).
    // Key message attempt spoken flag: applied by the owner 2026-12-05.
    expect(notApplied).toEqual(['20261127150000_workshop_objections_owner.sql', '20261201120000_workshop_objections_review.sql', '20261201130000_workshop_objections_audio.sql', '20261202120000_workshop_objections_unverified.sql', '20261219120000_thinking_bank.sql'])
  })
})
