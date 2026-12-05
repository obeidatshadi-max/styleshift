// @vitest-environment jsdom
// The rep's champion banner and the card it opens, in Arabic and in English.
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LanguageProvider } from '@/lib/i18n'
import ChampionBanner from './ChampionBanner'

const champions = { weekly: { name: 'Ali', avatarUrl: null, periodXp: 450 }, daily: { name: 'Sara', avatarUrl: null, periodXp: 60 } }
// Rep names, the card's monogram, the brand and the file format are not text to translate.
const ALLOWED = new Set(['Ali', 'Sara', 'A', 'StyleShift', 'PNG'])
const latinWords = (root: HTMLElement) => {
  const parts: string[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) parts.push(walker.currentNode.textContent ?? '')
  return (parts.join(' ').match(/[A-Za-z]+/g) ?? []).filter(w => !ALLOWED.has(w))
}

beforeEach(() => {
  vi.stubGlobal('React', React)
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => champions })))
})
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals() })

describe('ChampionBanner', () => {
  it('shows the banner and the opened card in Arabic with no English words', async () => {
    localStorage.setItem('styleshift_lang', 'ar')
    const { container } = render(<ChampionBanner companyName="شركة" period="كانون الأول 2026" />, { wrapper: LanguageProvider })
    await waitFor(() => expect(document.documentElement.dir).toBe('rtl'))
    fireEvent.click(await screen.findByText('بطل الأسبوع', { exact: false }))
    await waitFor(() => expect(container.textContent).toContain('بطل StyleShift'))
    expect(container.textContent).toContain('مجموع نقاط الخبرة')
    expect(container.textContent).toContain('شارك عبر واتساب')
    expect(latinWords(container)).toEqual([])
  })

  it('keeps the card in English when the app is in English', async () => {
    const { container } = render(<ChampionBanner companyName="Co" period="December 2026" />, { wrapper: LanguageProvider })
    fireEvent.click(await screen.findByText('Champion of the Week', { exact: false }))
    expect(container.textContent).toContain('StyleShift Champion')
    expect(container.textContent).toContain('🏆 #1 This Cycle')
    expect(container.textContent).toContain('Total XP')
    expect(container.textContent).toContain('⬇ Download card (PNG)')
    expect(container.textContent).toContain('This Week · December 2026 · StyleShift · Social Style Mastery')
  })

  it('names a rep who has not set a name in the app language, never the English word in Arabic', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ weekly: { name: null, avatarUrl: null, periodXp: 10 }, daily: { name: null, avatarUrl: null, periodXp: 5 } }) })))
    localStorage.setItem('styleshift_lang', 'ar')
    const { container } = render(<ChampionBanner companyName="شركة" period="كانون الأول 2026" />, { wrapper: LanguageProvider })
    await waitFor(() => expect(container.textContent).toContain('متصدّر اليوم: مندوب'))
    fireEvent.click(screen.getByText('بطل الأسبوع', { exact: false }))
    await waitFor(() => expect(container.textContent).toContain('بطل StyleShift'))
    expect(latinWords(container)).toEqual([])
  })

  it('keeps "Rep" for a rep with no name in English', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ weekly: { name: null, avatarUrl: null, periodXp: 10 }, daily: null }) })))
    const { container } = render(<ChampionBanner companyName="Co" period="December 2026" />, { wrapper: LanguageProvider })
    await waitFor(() => expect(container.textContent).toContain('Rep'))
  })
})
