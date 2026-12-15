import { expect, it } from 'vitest'
import { loginFor, safeRedirect } from './safe-redirect'

it('keeps a page of this app, with its query', () => {
  expect(safeRedirect('/join-group/ab12')).toBe('/join-group/ab12')
  expect(safeRedirect('/invite/ab12?signedIn=1')).toBe('/invite/ab12?signedIn=1')
})
it('refuses every way out of the app', () => {
  for (const bad of ['//evil.com', '/\\evil.com', '/\t/evil.com', '/.//evil.com', 'https://evil.com', 'javascript:alert(1)', 'evil', '', null, undefined])
    expect(safeRedirect(bad)).toBeNull()
})
it('refuses the sign-in page (a loop) and API routes', () => {
  for (const bad of ['/login', '/login?redirect=/login', '/api/groups/join']) expect(safeRedirect(bad)).toBeNull()
})
it('survives the round trip through the address bar', () => {
  const q = new URL(loginFor('/invite/ab?signedIn=1'), 'https://x.test').searchParams.get('redirect')
  expect(safeRedirect(q)).toBe('/invite/ab?signedIn=1')
})
