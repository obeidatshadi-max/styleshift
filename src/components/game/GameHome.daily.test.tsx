// @vitest-environment jsdom
// The daily challenge is explained once on the rep home: the top card has it, and the panel under
// "More" is only the leaderboard (review 2026-11-28 item 4). With an assignment on top, the panel
// under "More" is the place to play, so it keeps the full explanation and the play button.
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { LanguageProvider } from '@/lib/i18n'
import type { DailyLeaderboard } from '@/lib/daily-leaderboard'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
// Any query chain (select, eq, not, order, ...) resolves to no rows: this test is about layout, not data.
vi.mock('@/lib/supabase-browser', () => {
  const chain: unknown = new Proxy(() => {}, {
    get: (_t, key) => (key === 'then' ? (ok: (v: unknown) => void) => ok({ data: [], error: null }) : chain),
    apply: () => chain,
  })
  return { createClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) }, from: () => chain }) }
})
import GameHome from './GameHome'

const SUBTITLE = 'Three quick scenarios, one for each level.'
const daily: DailyLeaderboard = {
  picks: [{ level: 1, scenarioId: 1 }, { level: 2, scenarioId: 1 }, { level: 3, scenarioId: 1 }],
  today: '2026-12-05', todayLevelsDone: [], self: { id: 'r1', name: 'Ali', streak: 3, total: 9, doneToday: false, isSelf: true },
  standings: [{ id: 'r1', name: 'Ali', streak: 3, total: 9, doneToday: false, isSelf: true }, { id: 'r2', name: null, streak: 1, total: 2, doneToday: true, isSelf: false }],
} as DailyLeaderboard

const noop = () => {}
const props = {
  xp: 120, badges: [], earnedLevels: [1], decisions: 10, correct: 7, totalReactionMs: 0, reactionCount: 0, confidence: 50, role: 'rep',
  daily, standings: null, onStartAssignment: noop, onAssignmentShared: noop, avatarUrl: null, displayName: 'Ali',
  onUploadAvatar: async () => null, onStartDaily: noop, onShowHow: noop, onShowPrep: noop, onShowPerform: noop, onShowFieldCards: noop,
  onOpenCoach: noop, onOpenDoctor: noop, onStartLevel: noop, spsPending: false, onTakeSps: noop, tab: 'train' as const,
}

beforeEach(() => {
  vi.stubGlobal('React', React)
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, json: async () => null })))
})
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals() })

const count = (root: HTMLElement, text: string) => (root.textContent ?? '').split(text).length - 1

describe('rep home daily challenge', () => {
  it('explains today\'s challenge once: the panel under More is only the leaderboard', () => {
    const { container } = render(<GameHome {...props} assignment={null} />, { wrapper: LanguageProvider })
    fireEvent.click(screen.getByRole('button', { name: /More/ }))
    expect(count(container, "Play Today's Challenge")).toBe(1)
    expect(count(container, SUBTITLE)).toBe(0)
    expect(container.textContent).toContain('Team Leaderboard')
    expect(container.textContent).toContain('Rep') // teammate with no name
  })

  it('keeps the full panel with its play button under More when an assignment is on top', () => {
    const assignment = { completed: false, assignment: { id: 'a1', company_id: 'c', target_type: 'category', target_key: 'price', rep_ids: null, due_date: null, active: true, created_at: '2026-12-01' } } as never
    const { container } = render(<GameHome {...props} assignment={assignment} />, { wrapper: LanguageProvider })
    fireEvent.click(screen.getByRole('button', { name: /More/ }))
    expect(count(container, SUBTITLE)).toBe(1)
  })
})

describe('rep home for a rep with no team', () => {
  it('offers the join-team card and does not promise a manager sees the quiz', () => {
    const { container } = render(<GameHome {...props} earnedLevels={[1]} spsPending assignment={null} solo />, { wrapper: LanguageProvider })
    expect(screen.getByRole('region', { name: 'Join your team' })).toBeTruthy()
    expect(container.textContent).not.toContain("manager's dashboard")
    expect(container.textContent).toContain('your manager sees it once you join a team')
    expect(screen.getByRole('link', { name: 'Create a Team →' })).toBeTruthy()
  })

  it('shows neither to a rep who is in a team', () => {
    const { container } = render(<GameHome {...props} earnedLevels={[1]} spsPending assignment={null} />, { wrapper: LanguageProvider })
    expect(screen.queryByRole('region', { name: 'Join your team' })).toBeNull()
    expect(container.textContent).toContain("manager's dashboard")
    expect(screen.queryByRole('link', { name: 'Create a Team →' })).toBeNull()
  })
})
