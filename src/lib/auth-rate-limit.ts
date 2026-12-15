import { checkRateLimit } from './rate-limit'
import { createAdminClient } from './supabase-admin'

const WINDOW_SEC = 600

/**
 * Try limits (per 10 minutes) for sign-in and sign-up, counted in the database in one round trip.
 * The Blobs counter costs about 0.5-0.9 s per check, which was most of the wait at sign-in.
 *
 * Checks run in the order given and stop at the first full one, so a blocked connection never uses
 * up someone else's number. See supabase/migrations/20261215120000_auth_rate_limits.sql.
 *
 * When the database function is missing or fails, the Blobs counter decides instead. It enforces the
 * same limits and itself blocks when it is down, so there is no path without a limit.
 */
export async function checkAuthRateLimits(checks: { bucket: string; key: string; limit: number }[]): Promise<boolean> {
  try {
    const { data, error } = await createAdminClient()
      .rpc('check_auth_rate_limits', {
        p_keys: checks.map(c => `${c.bucket}:${c.key}`),
        p_limits: checks.map(c => c.limit),
        p_window_sec: WINDOW_SEC,
      })
      .abortSignal(AbortSignal.timeout(3000))
    if (!error && typeof data === 'boolean') return data
    console.warn('auth-rate-limit: using the Blobs counter', error?.code)
  } catch {
    console.warn('auth-rate-limit: using the Blobs counter')
  }
  for (const c of checks) if (!(await checkRateLimit(c.bucket, c.key, c.limit, WINDOW_SEC))) return false
  return true
}
