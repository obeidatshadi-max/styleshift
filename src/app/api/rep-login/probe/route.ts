import { NextResponse } from 'next/server'
import { getStore } from '@netlify/blobs'
import { createAdminClient } from '@/lib/supabase-admin'

// TEMPORARY, preview only: times the pieces of the rate limiter. Deleted before merge.
export async function GET() {
  if (process.env.CONTEXT === 'production') return new NextResponse(null, { status: 404 })
  const log: string[] = [`region ${process.env.AWS_REGION}`]
  const ms = async <T,>(name: string, fn: () => PromiseLike<T>) => {
    const t = performance.now()
    try { const r = await fn(); log.push(`${name} ${Math.round(performance.now() - t)}`); return r }
    catch (e) { log.push(`${name} ERROR ${String(e).slice(0, 120)}`); return null }
  }
  for (const consistency of ['eventual', 'strong'] as const) {
    const store = getStore({ name: 'rate-limits-probe', consistency })
    const key = `probe-${consistency}`
    for (let call = 1; call <= 3; call++) for (let loop = 1; loop <= 5; loop++) {
      const id = `${consistency} call${call} loop${loop}`
      const got = await ms(`${id} read`, () => store.getWithMetadata(key, { type: 'json' }))
      const w = await ms(`${id} write`, () => store.setJSON(key, { n: Math.random() }, got ? { onlyIfMatch: got.etag } : { onlyIfNew: true }))
      log.push(`modified ${w?.modified}`)
      if (w?.modified || !w) break
    }
  }
  const db = createAdminClient()
  for (let i = 0; i < 4; i++) await ms(`db${i}`, () => db.from('profiles').select('id').limit(1))
  return NextResponse.json(log)
}
