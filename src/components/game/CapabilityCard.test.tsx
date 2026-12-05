// @vitest-environment jsdom
// Capabilities still short of evidence share one line, instead of the same notice six times.
import React from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { LanguageProvider } from '@/lib/i18n'
import CapabilityCard from './CapabilityCard'
import { CAPABILITY_DIMENSIONS } from '@/scoring/capability'

const waiting = (d: string, sessionsUsed: number) => ({ dimension: d, eventsUsed: 1, sessionsUsed, limit: null, status: 'insufficient_evidence', needed: { events: 3, sessions: 2 } })
const scored = { dimension: 'interaction', eventsUsed: 5, sessionsUsed: 2, limit: null, status: 'scored', score: 70, band: 'strong', confidence: 'medium', trend: 'stable', evidence: { helped: [], hurt: [] } }
let dims: Record<string, unknown> = {}
beforeEach(() => {
  vi.stubGlobal('React', React)
  vi.stubGlobal('fetch', vi.fn(async (url: string) => url.includes('capability')
    ? { ok: true, json: async () => ({ configVersion: 'v', sessionsConsidered: 1, dimensions: dims }) }
    : { ok: false, json: async () => null }))
})
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals() })

it('lists the capabilities still waiting in one line, with the sessions still needed', async () => {
  dims = Object.fromEntries(CAPABILITY_DIMENSIONS.map(d => [d, d === 'interaction' ? scored : waiting(d, 1)]))
  const { container } = render(<CapabilityCard />, { wrapper: LanguageProvider })
  const box = await screen.findByTestId('cap-waiting')
  expect(box.textContent).toContain('Complete 1 more practice sessions to see them.')
  expect(container.textContent).not.toContain('Not enough information yet')
  expect(container.querySelectorAll('li')).toHaveLength(1)
  expect(container.textContent).toContain('70/100')
})

it('says so in Arabic, once', async () => {
  localStorage.setItem('styleshift_lang', 'ar')
  dims = Object.fromEntries(CAPABILITY_DIMENSIONS.map(d => [d, waiting(d, 2)]))
  const { container } = render(<CapabilityCard />, { wrapper: LanguageProvider })
  await screen.findByText(/لا يوجد تدريب كافٍ بعد لعرض:/)
  const box = screen.getByTestId('cap-waiting')
  expect(box.textContent).toContain('واصل التدريب لتظهر.')
  expect(container.textContent!.match(/لا يوجد تدريب كافٍ/g)).toHaveLength(1)
})
