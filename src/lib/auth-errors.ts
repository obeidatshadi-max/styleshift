/**
 * The sign-in and sign-up routes answer with an English sentence plus a short `code`. The screen
 * shows the code's text from the person's own dictionary, so an Arabic screen never shows English.
 */
export const AUTH_ERROR_CODES = [
  'tooMany', 'missing', 'badLogin', 'badCreds', 'badMobile', 'badPin', 'weakPin', 'badEmail', 'emailTaken', 'shortPassword',
  'badInvite', 'teamFull', 'joinBlocked', 'signInAfterJoin', 'network', 'generic',
] as const
export type AuthErrorCode = (typeof AUTH_ERROR_CODES)[number]

export const authErrorKey = (code: unknown): string =>
  `authErr.${(AUTH_ERROR_CODES as readonly unknown[]).includes(code) ? code : 'generic'}`

/** The same for an error Supabase returns straight to the browser. */
export function supabaseErrorCode(error: { status?: number; code?: string; message?: string }): AuthErrorCode {
  if (error.status === 429) return 'tooMany'
  if (error.code === 'invalid_credentials' || /invalid login credentials/i.test(error.message ?? '')) return 'badCreds'
  if (!error.status) return 'network'
  return 'generic'
}

/** POST that never throws: a dropped connection becomes the `network` code, not a stuck spinner. */
export async function postAuth(url: string, body: unknown): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; code: unknown }> {
  const res = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }).catch(() => null)
  if (!res) return { ok: false, code: 'network' }
  const data = await res.json().catch(() => null) as Record<string, unknown> | null
  return res.ok ? { ok: true, data: data ?? {} } : { ok: false, code: data?.code }
}
