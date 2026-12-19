import { expect, it, vi } from 'vitest'
import nextConfig from '../next.config'
import { NextRequest } from 'next/server'
import { proxy } from './proxy'
import { config } from './proxy'
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server'
const mocks = vi.hoisted(() => ({ createServerClient: vi.fn() }))
vi.mock('@supabase/ssr', () => ({ createServerClient: mocks.createServerClient }))
it('serves public fonts without authentication while protecting app and API routes', () => {
  for (const url of ['/fonts/plus-jakarta-sans-latin.woff2', '/fonts/ibm-plex-sans-arabic-400.woff2']) {
    expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })).toBe(false)
  }
  for (const url of ['/play', '/dashboard', '/api/reports/private-id']) {
    expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })).toBe(true)
  }
})
it('allows the bearer-authenticated report function to handle its own authentication', async () => {
  const res = await proxy(new NextRequest('https://style-shift.netlify.app/.netlify/functions/assemblyai-proxy'))
  expect(res.headers.get('location')).toBeNull()
  expect(res.headers.get('x-middleware-next')).toBe('1')
  expect(mocks.createServerClient).not.toHaveBeenCalled()
})
it('lets the hourly reminder trigger reach its route, which checks its own secret', async () => {
  mocks.createServerClient.mockClear()
  const res = await proxy(new NextRequest('https://style-shift.netlify.app/api/push/send', { method: 'POST' }))
  expect(res.headers.get('location')).toBeNull()
  expect(res.headers.get('x-middleware-next')).toBe('1')
  expect(mocks.createServerClient).not.toHaveBeenCalled()
})
it('lets the live voice agent report its call, which the route checks by its own bot token', async () => {
  mocks.createServerClient.mockClear()
  const res = await proxy(new NextRequest('https://style-shift.netlify.app/api/voice-partner/live-transcript', { method: 'POST', headers: { authorization: 'Bearer t' } }))
  expect(res.headers.get('location')).toBeNull()
  expect(res.headers.get('x-middleware-next')).toBe('1')
  expect(mocks.createServerClient).not.toHaveBeenCalled()
})
it('still sends other voice partner calls without a session to login', async () => {
  mocks.createServerClient.mockReturnValueOnce({ auth: { getUser: async () => ({ data: { user: null } }), getClaims: async () => ({ data: null }) } })
  const res = await proxy(new NextRequest('https://style-shift.netlify.app/api/voice-partner/live-judge', { method: 'POST' }))
  expect(res.headers.get('location')).toContain('/login')
})
it('serves the classroom arena page and its self-authenticating API without a session', () => {
  expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url: '/arena.html' })).toBe(false)
  expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url: '/api/arena' })).toBe(false)
  expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url: '/api/arena/photo' })).toBe(false)
  expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url: '/api/assignments' })).toBe(true)
  expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url: '/dashboard' })).toBe(true)
})
it('serves the workshop objection bank page and its API without a session', () => {
  expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url: '/objections.html' })).toBe(false)
  expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url: '/objections' })).toBe(false)
  expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url: '/objections-trainer' })).toBe(false)
  expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url: '/objections-other' })).toBe(true)
  expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url: '/api/objections' })).toBe(false)
  expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url: '/objections-trainer.html' })).toBe(false)
  expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url: '/api/objections/trainer' })).toBe(false)
})
it('serves the Smart Questions bank pages and API without a session, but not other pages', () => {
  for (const url of ['/thinking', '/thinking.html', '/thinking-trainer', '/thinking-trainer.html', '/api/thinking', '/api/thinking/trainer', '/api/thinking/transcribe'])
    expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url }), url).toBe(false)
  expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url: '/thinking-other' })).toBe(true)
})
it('sends the short Objection Bank and Smart Questions addresses to their pages instead of the login', async () => {
  expect(await nextConfig.redirects!()).toEqual([
    { source: '/objections', destination: '/objections.html', permanent: false },
    { source: '/objections-trainer', destination: '/objections-trainer.html', permanent: false },
    { source: '/thinking', destination: '/thinking.html', permanent: false },
    { source: '/thinking-trainer', destination: '/thinking-trainer.html', permanent: false },
  ])
})
it('lets anyone open a certificate check page, while other pages still need a session', async () => {
  mocks.createServerClient.mockReturnValue({ auth: { getClaims: async () => ({ data: null }) } })
  const verify = await proxy(new NextRequest('https://style-shift.netlify.app/verify/ABCDEFGHJKMN'))
  expect(verify.headers.get('location')).toBeNull()
  const dashboard = await proxy(new NextRequest('https://style-shift.netlify.app/dashboard'))
  expect(dashboard.headers.get('location')).toContain('/login')
})
it('shows the home page at /welcome to anyone, signed in or not', async () => {
  mocks.createServerClient.mockReturnValue({ auth: { getClaims: async () => ({ data: null }) } })
  const res = await proxy(new NextRequest('https://style-shift.netlify.app/welcome'))
  expect(res.headers.get('location')).toBeNull()
})
const session = (sub: string | null) => mocks.createServerClient.mockReturnValueOnce({ auth: { getClaims: async () => ({ data: sub ? { claims: { sub } } : null }) } })
const sentTo = async (path: string) => (await proxy(new NextRequest(`https://style-shift.netlify.app${path}`))).headers.get('location')
it('remembers the page a signed-out person wanted, except /play and API calls', async () => {
  session(null); expect(await sentTo('/dashboard/report?x=1')).toBe('https://style-shift.netlify.app/login?redirect=%2Fdashboard%2Freport%3Fx%3D1')
  session(null); expect(await sentTo('/play')).toBe('https://style-shift.netlify.app/login')
  session(null); expect(await sentTo('/api/assignments')).toBe('https://style-shift.netlify.app/login')
})
it('sends a signed-in person on /login to the page they wanted, never off the site', async () => {
  session('u1'); expect(await sentTo('/login?redirect=%2Fjoin-group%2Fab')).toBe('https://style-shift.netlify.app/join-group/ab')
  session('u1'); expect(await sentTo('/login?redirect=%2F%2Fevil.com')).toBe('https://style-shift.netlify.app/play')
  session('u1'); expect(await sentTo('/login')).toBe('https://style-shift.netlify.app/play')
})
