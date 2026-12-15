const BASE = 'https://app.invalid'

/**
 * A ?redirect= value comes from the address bar, so it may only name a page of this app. Returns
 * the cleaned path, or null for anything that would leave the site (//evil.com, /\evil.com,
 * https://…) or bounce back into the sign-in screen or an API route.
 */
export function safeRedirect(value: string | null | undefined): string | null {
  if (!value || !value.startsWith('/')) return null
  let url: URL
  try { url = new URL(value, BASE) } catch { return null }
  if (url.origin !== BASE || url.pathname.startsWith('//')) return null
  if (/^\/(login|api)(\/|$)/.test(url.pathname)) return null
  return url.pathname + url.search
}

/** The sign-in address that brings the person back to `path` afterwards. */
export const loginFor = (path: string) => `/login?redirect=${encodeURIComponent(path)}`
