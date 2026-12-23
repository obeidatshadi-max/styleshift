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
  it('gives feedback after about ten seconds, then swaps in the stored result when it arrives', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    live.sessionId = 'call-1'
    let reads = 0
    vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
      if (!String(input).includes('session-result')) return Response.json({ outcome: 'escalated', objectionType: 'doubt', clearSteps: ['clarify'], turnCount: 1 })
      reads += 1
      return reads < 5 ? Response.json({ error: 'not_judged' }, { status: 404 }) : Response.json({ ok: true, outcome: 'won' })
    })
    await begin()
    await act(async () => fireEvent.click(screen.getByText('End Call')))
    await act(async () => { await vi.advanceTimersByTimeAsync(10500) })
    expect(screen.getByText('Needs more practice')).toBeTruthy()
    expect(screen.getByText(/✓ Clarify/)).toBeTruthy()
    expect(screen.getByText(/Repeat the doctor’s concern/)).toBeTruthy() // first missing step
    expect(screen.queryByText(/could not save the session/)).toBeNull() // not known yet
    await act(async () => { await vi.advanceTimersByTimeAsync(12000) })
    expect(screen.getByText('Concern resolved')).toBeTruthy()
    expect(screen.getByText('Coaching report: call-1')).toBeTruthy()
    expect(screen.queryByText(/✓ Clarify/)).toBeNull() // those steps explained a different verdict
  })
  it('keeps the steps on screen when the stored result agrees with the first feedback', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    live.sessionId = 'call-1'
    let reads = 0
    vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
      if (!String(input).includes('session-result')) return Response.json({ outcome: 'escalated', objectionType: 'doubt', clearSteps: ['clarify'], turnCount: 1 })
      reads += 1
      return reads < 5 ? Response.json({ error: 'not_judged' }, { status: 404 }) : Response.json({ ok: true, outcome: 'escalated' })
    })
    await begin()
    await act(async () => fireEvent.click(screen.getByText('End Call')))
    await act(async () => { await vi.advanceTimersByTimeAsync(23000) })
    expect(screen.getByText('Coaching report: call-1')).toBeTruthy()
    expect(screen.getByText(/✓ Clarify/)).toBeTruthy()
    expect(screen.queryByText(/still checking/)).toBeNull()
  })
  it('starts another call from the result, logging the finished one', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ outcome: 'won', objectionType: 'doubt', clearSteps: [], turnCount: 1 }))
    const onAgain = vi.fn()
    render(createElement(LanguageProvider, null, createElement(VoicePartnerLive, { doctor, onDone: vi.fn(), onAgain })))
    fireEvent.click(screen.getByRole('checkbox')); fireEvent.click(screen.getByText('Start Call'))
    await act(async () => fireEvent.click(screen.getByText('End Call')))
    fireEvent.click(await screen.findByText('Practise with this doctor again'))
    expect(onAgain).toHaveBeenCalledWith('won', { turns: 1, openingCrisis: 'What is the evidence?' })
    expect(live.connect).toHaveBeenCalledTimes(2)
    expect(screen.getByText('End Call')).toBeTruthy()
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
