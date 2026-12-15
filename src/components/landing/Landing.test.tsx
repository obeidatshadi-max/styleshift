// @vitest-environment jsdom
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { LanguageProvider, preloadArabic } from '@/lib/i18n'

const m = vi.hoisted(() => ({ params: new URLSearchParams() }))
vi.mock('@/lib/supabase-browser', () => ({ createClient: () => ({ auth: { signInWithPassword: vi.fn(), resetPasswordForEmail: vi.fn() } }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => m.params }))
import Landing, { CREATE_ACCOUNT, CREATE_MANAGER } from './Landing'
import LoginForm from '@/components/auth/LoginForm'

const wrap = (node: React.ReactElement) => render(React.createElement(LanguageProvider, null, node))
beforeEach(() => { vi.stubGlobal('React', React); m.params = new URLSearchParams() })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear() })

describe('Landing', () => {
  it('leads with the whole-visit promise, not training', () => {
    wrap(<Landing />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Walk into every visit prepared. Walk out knowing your next step.')
    for (const step of ['Prepare', 'Practice', 'Review', 'Follow up']) expect(screen.getByRole('heading', { name: step })).toBeTruthy()
    expect(screen.getByText(/Read each doctor's style, shift yours to fit/)).toBeTruthy()
    const order = ['Before, during and after every visit', 'Read every doctor in the first minute', 'Built for reps. Built for the people who lead them.']
    const tops = order.map(h => screen.getByRole('heading', { name: h }).compareDocumentPosition(screen.getByRole('heading', { name: order[0] })))
    expect(tops[1] & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
    expect(screen.getByRole('heading', { name: order[1] }).compareDocumentPosition(screen.getByRole('heading', { name: order[2] })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByText('If you are a rep')).toBeTruthy()
    expect(screen.getByText('If you lead a team')).toBeTruthy()
  })

  it('offers Create account and Sign in at the top and bottom, and routes managers to manager sign-up', () => {
    wrap(<Landing />)
    const hrefs = (label: string) => screen.getAllByText(label).map(a => a.closest('a')!.getAttribute('href'))
    expect(hrefs('Create Account').filter(h => h === CREATE_ACCOUNT)).toHaveLength(3)
    expect(hrefs('Create Account').filter(h => h === CREATE_MANAGER)).toHaveLength(1)
    expect(hrefs('Sign In')).toEqual(['/login', '/login'])
    expect(screen.getByText(/Team manager\?/).closest('a')!.getAttribute('href')).toBe(CREATE_MANAGER)
    expect(screen.getByText(/Did your manager send you an invite link/).closest('a')!.getAttribute('href')).toBe('/login?mode=invite')
  })

  it('labels the phone mockup as a sample, so it is never read as a real doctor', () => {
    wrap(<Landing />)
    expect(screen.getAllByText('Sample screen').length).toBeGreaterThan(0)
  })

  it('speaks Arabic when the app is Arabic', async () => {
    localStorage.setItem('styleshift_lang', 'ar')
    await preloadArabic()
    wrap(<Landing />)
    expect((await screen.findByText(/ادخل كل زيارة وأنت مستعد/)).closest('h1')).toBeTruthy()
    expect(screen.getAllByText('تسجيل الدخول').length).toBe(2)
    expect(screen.getAllByText('إنشاء حساب').length).toBeGreaterThan(0)
  })
})

describe('the sign-in screen opens on the form the home page linked to', () => {
  const fromLink = (href: string) => { m.params = new URL(href, 'https://x.test').searchParams }

  it('manager sign-up link opens the manager tab in sign-up mode', () => {
    fromLink(CREATE_MANAGER)
    wrap(<LoginForm />)
    expect(screen.getAllByText('Create Account').length).toBeGreaterThan(0)
    expect(screen.getByText('Already have an account? Sign in')).toBeTruthy()
    expect(screen.getByLabelText('Email')).toBeTruthy()
  })

  it('create-account link opens the rep email form in sign-up mode', () => {
    fromLink(CREATE_ACCOUNT)
    wrap(<LoginForm />)
    expect(screen.getByLabelText('Email')).toBeTruthy()
    expect(screen.getByText('Already have an account? Sign in')).toBeTruthy()
  })

  it('uses the same promise as the home page, not the old training wording', () => {
    wrap(<LoginForm />)
    expect(screen.getByText('Read the doctor · Shift your approach')).toBeTruthy()
    expect(screen.getByText('Field coach for pharma reps')).toBeTruthy()
    fireEvent.click(screen.getByText('How it works'))
    expect(screen.getByRole('heading', { name: 'Walk into every visit prepared. Walk out knowing your next step.' })).toBeTruthy()
    expect(screen.getByText(/Read each doctor's style, shift yours to fit/)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/Win the call|Social Style Mastery/)
  })

  it('a plain /login opens on sign-in, one box for mobile or email', () => {
    wrap(<LoginForm />)
    expect(screen.getByLabelText('Mobile number or email')).toBeTruthy()
    expect(screen.queryByText('Already have an account? Sign in')).toBeNull()
  })

  it('a sign-up link that names no kind asks which one fits', () => {
    fromLink('/login?mode=signup')
    wrap(<LoginForm />)
    for (const choice of [/My manager invited me/, /I practise on my own/, /I manage a team/]) expect(screen.getByRole('button', { name: choice })).toBeTruthy()
    expect(screen.queryByLabelText('Email')).toBeNull()
  })
})
