// @vitest-environment jsdom
// An Arabic rep should not be told on the home screen to practise in English.
import React from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { LanguageProvider } from '@/lib/i18n'
import MicroPractice from './MicroPractice'

const drill = { id: 'd1', type: 'precision', difficulty: 'easy', durationMin: 2, objective: 'Ask one precise question', history: null }
beforeEach(() => {
  vi.stubGlobal('React', React)
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ drills: [drill], prompts: { d1: 'Prompt' }, drillLang: 'en' }) })))
})
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals() })

it('leaves English-only drills off the Arabic home list', async () => {
  localStorage.setItem('styleshift_lang', 'ar')
  const { container } = render(<MicroPractice />, { wrapper: LanguageProvider })
  await waitFor(() => expect(fetch).toHaveBeenCalled())
  await waitFor(() => expect(container.textContent).toBe(''))
})

it('still opens an English-only drill a coach task points to, with the note', async () => {
  localStorage.setItem('styleshift_lang', 'ar')
  render(<MicroPractice focusDrillId="d1" onClose={() => {}} />, { wrapper: LanguageProvider })
  expect(await screen.findByText('Prompt', { exact: false })).toBeTruthy()
})

it('shows the list to an English rep', async () => {
  const { container } = render(<MicroPractice />, { wrapper: LanguageProvider })
  await waitFor(() => expect(container.querySelectorAll('button').length).toBeGreaterThan(0))
  expect(container.textContent).not.toContain('only in English')
})
