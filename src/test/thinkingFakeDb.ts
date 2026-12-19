import { randomUUID } from 'node:crypto'
import { vi } from 'vitest'
import { buildSeed, seedRow } from '@/lib/thinking-seed'

/** In-memory stand-in for the query-builder calls the /api/thinking routes make. */
type Row = Record<string, unknown>
export interface FakeState {
  thinking_items: Row[]
  thinking_participants: Row[]
  thinking_contributions: Row[]
  storage: Map<string, unknown>
  removed: string[]
}

export function newState(): FakeState {
  return { thinking_items: [], thinking_participants: [], thinking_contributions: [], storage: new Map(), removed: [] }
}

/** Seed rows as they land in the table (defaults the migration adds). */
export function seededItems(): Row[] {
  return buildSeed().map(seedRow).map(r => ({
    ...r, trainer_text_ar: '', trainer_text_ar_f: '', review_status: 'pending', approved_version: null, duplicate_of: null, review_note: '',
  }))
}

/** Approves the given ids at their current version. */
export function approve(state: FakeState, ids: string[] | ((r: Row) => boolean)) {
  for (const r of state.thinking_items)
    if (typeof ids === 'function' ? ids(r) : ids.includes(String(r.id))) { r.review_status = 'approved'; r.approved_version = r.version }
}

const CONTRIBUTION_DEFAULTS = (): Row => ({
  id: randomUUID(), review_status: 'pending', content_version: 1, approved_version: null, audio_path: '', trainer_text: '',
  labels: [], demonstrated_skills: [], sensitive: false, duplicate_of: null, is_demo: false, skipped: false, annotations: {},
  created_at: new Date().toISOString(),
})

export function fakeAdmin(state: FakeState) {
  return {
    storage: {
      from: () => ({
        remove: vi.fn(async (paths: string[]) => { paths.forEach(p => { state.storage.delete(p); state.removed.push(p) }); return { error: null } }),
        upload: vi.fn(async (path: string, blob: unknown) => { state.storage.set(path, blob); return { error: null } }),
        createSignedUrl: vi.fn(async (path: string) => ({ data: { signedUrl: `https://signed.example/${path}` }, error: null })),
      }),
    },
    from(table: keyof Omit<FakeState, 'storage' | 'removed'>) {
      let op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select'
      let payload: Row | Row[] = {}
      let upsertOpts: { onConflict?: string; ignoreDuplicates?: boolean } = {}
      const filters: ((r: Row) => boolean)[] = []
      let limit = Infinity
      let cols: string[] | null = null
      const pick = (list: Row[]) =>
        cols && !cols.includes('*') ? list.map(r => Object.fromEntries(cols!.map(c => [c, r[c]]))) : list.map(r => ({ ...r }))
      const match = () => state[table].filter(r => filters.every(f => f(r)))
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const q: any = {
        select: (c?: string) => { if (c) cols = c.split(',').map(x => x.trim()); return q },
        order: () => q,
        limit: (n: number) => { limit = n; return q },
        insert: (p: Row) => { op = 'insert'; payload = p; return q },
        upsert: (p: Row | Row[], o: typeof upsertOpts) => { op = 'upsert'; payload = p; upsertOpts = o ?? {}; return q },
        update: (p: Row) => { op = 'update'; payload = p; return q },
        delete: () => { op = 'delete'; return q },
        eq: (c: string, v: unknown) => { filters.push(r => r[c] === v); return q },
        neq: (c: string, v: unknown) => { filters.push(r => r[c] !== v); return q },
        in: (c: string, v: unknown[]) => { filters.push(r => v.includes(r[c])); return q },
        run() {
          if (op === 'insert') {
            const p = payload as Row
            if (table === 'thinking_contributions') {
              if (state.thinking_contributions.some(r => r.owner_hash === p.owner_hash && r.client_id === p.client_id))
                return { data: null, error: { code: '23505', message: 'duplicate' } }
              const row = { ...CONTRIBUTION_DEFAULTS(), ...p }
              state.thinking_contributions.unshift(row)
              return { data: pick([row]), error: null }
            }
            state[table].unshift({ ...p })
            return { data: pick([p]), error: null }
          }
          if (op === 'upsert') {
            const list = Array.isArray(payload) ? payload : [payload]
            const key = upsertOpts.onConflict ?? 'id'
            const added: Row[] = []
            for (const p of list) {
              const existing = state[table].find(r => r[key] === p[key])
              if (existing) { if (!upsertOpts.ignoreDuplicates) Object.assign(existing, p) } else {
                const row = table === 'thinking_items'
                  ? { trainer_text_ar: '', trainer_text_ar_f: '', review_status: 'pending', approved_version: null, ...p }
                  : table === 'thinking_participants' ? { consent_audio: false, consent_training: false, c_block_done_at: null, ...p } : { ...p }
                state[table].push(row)
                added.push(row)
              }
            }
            return { data: pick(added), error: null }
          }
          if (op === 'delete') {
            const hit = match()
            state[table] = state[table].filter(r => !hit.includes(r)) as Row[]
            if (table === 'thinking_participants') {
              const gone = new Set(hit.map(r => r.owner_hash))
              state.thinking_contributions = state.thinking_contributions.filter(r => !gone.has(r.owner_hash))
            }
            return { data: pick(hit), error: null }
          }
          if (op === 'update') {
            const hit = match()
            hit.forEach(r => Object.assign(r, payload))
            return { data: pick(hit), error: null }
          }
          return { data: pick(match().slice(0, limit)), error: null }
        },
        then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(q.run()).then(res, rej),
      }
      return q
    },
  }
}
