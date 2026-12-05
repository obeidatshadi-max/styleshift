import { describe, expect, it } from 'vitest'
import nextConfig, { SECURITY_HEADERS } from '../../next.config'

describe('security headers', () => {
  it('apply to every path and hide the framework banner', async () => {
    expect(nextConfig.poweredByHeader).toBe(false)
    const rules = await nextConfig.headers!()
    expect(rules).toEqual([{ source: '/:path*', headers: SECURITY_HEADERS }])
  })

  it('block framing by other sites and keep the microphone for this site', () => {
    const get = (k: string) => SECURITY_HEADERS.find(h => h.key === k)?.value ?? ''
    expect(get('Content-Security-Policy')).toContain("frame-ancestors 'none'")
    expect(get('X-Frame-Options')).toBe('DENY')
    expect(get('Permissions-Policy')).toContain('microphone=(self)')
    // Scripts are not restricted: a script-src without nonces would break Next.js pages.
    expect(get('Content-Security-Policy')).not.toContain('script-src')
  })
})
