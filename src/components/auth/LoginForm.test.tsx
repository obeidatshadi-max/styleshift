// @vitest-environment jsdom
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LanguageProvider } from '@/lib/i18n'

const m = vi.hoisted(() => ({
  signIn: vi.fn(async () => ({ error: null })), push: vi.fn(), refresh: vi.fn(),
  params: new URLSearchParams(),
}))
vi.mock('@/lib/supabase-browser', () => ({
  createClient: () => ({ auth: { signInWithPassword: m.signIn } }),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: m.push, refresh: m.refresh }),
  useSearchParams: () => m.params,
}))
import LoginForm from './LoginForm'

const wrap = () => render(React.createElement(LanguageProvider, null, <LoginForm />))
beforeEach(() => { vi.stubGlobal('React', React); m.params = new URLSearchParams() })
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); localStorage.clear() })

const signInAsManager = () => {
  fireEvent.change(screen.getByLabelText('Mobile number or email'), { target: { value: 'mgr@example.com' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret1' } })
  fireEvent.click(screen.getByRole('button', { name: 'Sign In' }))
}

describe('LoginForm: email sign-in', () => {
  it('opens the manager dashboard, not the practice game', async () => {
    wrap()
    signInAsManager()
    await waitFor(() => expect(m.push).toHaveBeenCalledWith('/dashboard'))
    expect(m.signIn).toHaveBeenCalledWith({ email: 'mgr@example.com', password: 'secret1' })
  })

  it('still honours an explicit ?redirect= target', async () => {
    m.params = new URLSearchParams('redirect=/dashboard/report')
    wrap()
    signInAsManager()
    await waitFor(() => expect(m.push).toHaveBeenCalledWith('/dashboard/report'))
  })
})

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const answer = (status: number, body: unknown) => {
  const f = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body), { status }))
  vi.stubGlobal('fetch', f)
  return f
}

describe('LoginForm: mobile + PIN in the same box', () => {
  it('sends a number, even in Arabic digits, to the PIN sign-in', async () => {
    const f = answer(200, { ok: true })
    wrap(); type('Mobile number or email', '٠٧٩٠١٢٣٤٥٦٧'); type('PIN', '482913'); press('Sign In')
    await waitFor(() => expect(m.push).toHaveBeenCalledWith('/play'))
    expect(f.mock.calls[0][0]).toBe('/api/rep-login')
    expect(m.signIn).not.toHaveBeenCalled()
  })
  it('shows an error in Arabic on an Arabic screen, not the server sentence', async () => {
    localStorage.setItem('styleshift_lang', 'ar')
    answer(401, { error: 'Incorrect mobile number or PIN.', code: 'badCreds' })
    wrap()
    fireEvent.change(await screen.findByLabelText('رقم الموبايل أو البريد الإلكتروني'), { target: { value: '07901234567' } })
    type('الرمز السري', '111112'); press('تسجيل الدخول')
    expect((await screen.findByRole('alert')).textContent).toContain('البيانات غير صحيحة')
  })
  it('recovers from a dropped connection instead of spinning for ever', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('failed') }))
    wrap(); type('Mobile number or email', '07901234567'); type('PIN', '482913'); press('Sign In')
    expect((await screen.findByRole('alert')).textContent).toContain('No connection')
    expect((screen.getByRole('button', { name: 'Sign In' }) as HTMLButtonElement).disabled).toBe(false)
  })
  it('never follows a redirect off the site', async () => {
    m.params = new URLSearchParams({ redirect: '//evil.com' })
    answer(200, { ok: true })
    wrap(); type('Mobile number or email', '07901234567'); type('PIN', '482913'); press('Sign In')
    await waitFor(() => expect(m.push).toHaveBeenCalledWith('/play'))
  })
})

describe('LoginForm: sign-up', () => {
  const start = (who: RegExp) => { wrap(); press('New here? Create an account'); press(who) }
  it('takes a new manager to team setup', async () => {
    answer(200, { ok: true })
    start(/I manage a team/); type('Email', 'm@x.com'); type('Password', 'secret1'); press('Create Account')
    await waitFor(() => expect(m.push).toHaveBeenCalledWith('/onboarding'))
  })
  it('sends the solo rep\'s name and returns them to the group link they came from', async () => {
    m.params = new URLSearchParams({ redirect: '/join-group/ab12' })
    const f = answer(200, { ok: true })
    start(/on my own/); type('Your name (optional)', 'Ali'); type('Email', 'a@x.com'); type('Password', 'secret1'); press('Create Account')
    await waitFor(() => expect(m.push).toHaveBeenCalledWith('/join-group/ab12'))
    expect(JSON.parse(String(f.mock.calls[0][1].body))).toMatchObject({ name: 'Ali', email: 'a@x.com' })
  })
  it('signs in someone who already has the account, and says so when the password is wrong', async () => {
    answer(409, { code: 'emailTaken' })
    start(/on my own/); type('Email', 'a@x.com'); type('Password', 'secret1')
    m.signIn.mockResolvedValueOnce({ error: { status: 400, code: 'invalid_credentials' } } as never)
    press('Create Account')
    expect((await screen.findByRole('alert')).textContent).toContain('already has an account')
    press('Create Account')
    await waitFor(() => expect(m.push).toHaveBeenCalledWith('/dashboard'))
  })
  it('opens the team page from a pasted invite link', () => {
    start(/invited me/); type('Team link or code', 'https://style-shift.netlify.app/invite/ab12cd34'); press('Continue')
    expect(m.push).toHaveBeenCalledWith('/invite/ab12cd34')
  })
})
