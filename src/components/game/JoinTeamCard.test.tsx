// @vitest-environment jsdom
// A rep who signed up alone pastes the team link a manager shared and joins with the same account.
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LanguageProvider } from '@/lib/i18n'
import JoinTeamCard from './JoinTeamCard'

let reply: { status: number; body: unknown } = { status: 200, body: { company: { name: 'Team Basra' } } }
const fetchMock = vi.fn(async (_url: string, _init?: { body?: string }) => ({ ok: reply.status === 200, status: reply.status, json: async () => reply.body }))
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.stubGlobal('React', React)
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockClear()
  reply = { status: 200, body: { company: { name: 'Team Basra' } } }
})
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); vi.useRealTimers() })

const paste = (text: string) => {
  fireEvent.change(screen.getByLabelText('Team link or code'), { target: { value: text } })
  fireEvent.click(screen.getByText('Join team'))
}

describe('JoinTeamCard', () => {
  it('sends the code from a pasted link, confirms, then reloads the home', async () => {
    const onJoined = vi.fn()
    render(<JoinTeamCard onJoined={onJoined} />, { wrapper: LanguageProvider })
    paste('https://style-shift.netlify.app/invite/ab12cd34')
    await screen.findByText('You joined Team Basra.')
    expect(fetchMock.mock.calls[0][0]).toBe('/api/invite')
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body!)).toEqual({ code: 'ab12cd34' })
    vi.advanceTimersByTime(1300)
    await waitFor(() => expect(onJoined).toHaveBeenCalled())
  })

  it('does not call the server for text that is not a link or code', () => {
    render(<JoinTeamCard onJoined={vi.fn()} />, { wrapper: LanguageProvider })
    paste('my manager said hi')
    expect(screen.getByRole('alert').textContent).toBe('That does not look like a team link. Paste the link your manager sent.')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    [404, 'This team link is not valid. Ask your manager for a new one.'],
    [403, 'This team is full. Ask your manager.'],
    [409, 'You already belong to a team.'],
    [429, 'Too many tries. Wait a few minutes and try again.'],
    [500, 'Could not join the team. Try again.'],
  ])('explains a %i in the rep\'s words', async (status, text) => {
    reply = { status, body: { error: 'English server text' } }
    render(<JoinTeamCard onJoined={vi.fn()} />, { wrapper: LanguageProvider })
    paste('ab12cd34')
    expect((await screen.findByRole('alert')).textContent).toBe(text)
  })

  it('reads in Arabic, with no English words except the link example', async () => {
    localStorage.setItem('styleshift_lang', 'ar')
    const { container } = render(<JoinTeamCard onJoined={vi.fn()} />, { wrapper: LanguageProvider })
    await screen.findByText('انضم إلى فريقك')
    reply = { status: 404, body: {} }
    fireEvent.change(screen.getByLabelText('رابط الفريق أو رمزه'), { target: { value: 'ab12cd34' } })
    fireEvent.click(screen.getByText('انضم إلى الفريق'))
    expect((await screen.findByRole('alert')).textContent).toBe('رابط الفريق هذا غير صالح. اطلب رابطاً جديداً من مديرك.')
    const words = (container.textContent!.match(/[A-Za-z]+/g) ?? []).filter(w => w !== 'StyleShift')
    expect(words).toEqual([])
  })
})
