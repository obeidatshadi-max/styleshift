// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { LanguageProvider } from '@/lib/i18n'
import type { Doctor } from '@/types/game'
import VoicePartnerLive from './VoicePartnerLive'

const live = vi.hoisted(() => ({
  state: 'live', errorKind: null, activity: 'listening', muted: false,
  transcript: [{ role: 'doctor', text: 'What is the evidence?' }, { role: 'rep', text: 'Which outcomes matter to you?' }],
  connect: vi.fn(), disconnect: vi.fn(), toggleMute: vi.fn(), sessionId: null as string | null,
}))
vi.mock('@/hooks/useVoiceLive', () => ({ useVoiceLive: () => live }))
vi.mock('./PracticeReport', () => ({ default: ({ sessionId }: { sessionId: string }) => createElement('div', null, `Coaching report: ${sessionId}`) }))
vi.mock('@/lib/supabase-browser', () => ({ createClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }) }))
const doctor = { id: 'doc-1', name: 'Dr. Salim' } as Doctor
beforeEach(() => { live.state = 'live'; live.sessionId = null; live.disconnect.mockResolvedValue(live.transcript) })
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks(); vi.useRealTimers(); localStorage.clear() })
async function begin(onDone = vi.fn()) {
  render(createElement(LanguageProvider, null, createElement(VoicePartnerLive, { doctor, onDone })))
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.click(screen.getByText('Start Call'))
  await screen.findByText('End Call')
  return onDone
}

describe('live practice feedback', () => {
  it('shows the result the server stored from the agent report, and keeps the user on it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    live.sessionId = 'call-1'
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async input => String(input).includes('session-result')
      ? Response.json({ ok: true, outcome: 'escalated' }) : Response.json({}))
    const onDone = await begin()
    expect(screen.getByText('Which outcomes matter to you?')).toBeTruthy()
    await act(async () => fireEvent.click(screen.getByText('End Call')))
    await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
    await screen.findByText('Needs more practice')
    expect(screen.getByText('Coaching report: call-1')).toBeTruthy()
    expect(screen.queryByText('Your conversation was scored, but we could not save the session.')).toBeNull()
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('live-judge'))).toBe(false)
    expect(onDone).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Back to doctor'))
    expect(onDone).toHaveBeenCalledWith('escalated', { turns: 1, openingCrisis: 'What is the evidence?' })
  })
  it('when no stored result arrives, scores the on-screen transcript as unsaved feedback', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    live.sessionId = 'call-1'
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async input => String(input).includes('session-result')
      ? Response.json({ error: 'not_judged' }, { status: 404 })
      : Response.json({ outcome: 'won', objectionType: 'doubt', clearSteps: [], turnCount: 1, saved: false }))
    await begin()
    await act(async () => fireEvent.click(screen.getByText('End Call')))
    await act(async () => { await vi.advanceTimersByTimeAsync(40000) })
    await screen.findByText('Your conversation was scored, but we could not save the session.')
    expect(screen.getByText('Concern resolved')).toBeTruthy()
    expect(screen.queryByText(/Coaching report:/)).toBeNull()
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('session-result'))).toHaveLength(7)
  })
  it('does not turn a failed judge into a poor performance result', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'))
    const onDone = await begin()
    await act(async () => fireEvent.click(screen.getByText('End Call')))
    await screen.findByText('Not scored')
    fireEvent.click(screen.getByText('Back to doctor'))
    expect(onDone).toHaveBeenCalledWith('unscored', expect.objectContaining({ turns: 1 }))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('explains when scoring succeeds but saving fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async input => String(input).includes('live-judge')
      ? Response.json({ outcome: 'won', objectionType: 'doubt', clearSteps: [], turnCount: 1 }) : new Response('', { status: 500 }))
    await begin()
    await act(async () => fireEvent.click(screen.getByText('End Call')))
    await screen.findByText('Your conversation was scored, but we could not save the session.')
    expect(screen.getByText('Concern resolved')).toBeTruthy()
  })
  it('distinguishes an interrupted call from a scored result', async () => {
    const onDone = vi.fn()
    const view = render(createElement(LanguageProvider, null, createElement(VoicePartnerLive, { doctor, onDone })))
    fireEvent.click(screen.getByRole('checkbox')); fireEvent.click(screen.getByText('Start Call'))
    live.state = 'error'
    view.rerender(createElement(LanguageProvider, null, createElement(VoicePartnerLive, { doctor, onDone })))
    fireEvent.click(screen.getByText('Back to doctor'))
    expect(onDone).toHaveBeenCalledWith('interrupted', expect.objectContaining({ turns: 1 }))
  })
})
