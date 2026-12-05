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
beforeEach(() => { vi.stubGlobal('React', React); m.params = new URLSearchParams('tab=manager') })
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); localStorage.clear() })

const signInAsManager = () => {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'mgr@example.com' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret1' } })
  fireEvent.click(screen.getByRole('button', { name: 'Sign In' }))
}

describe('LoginForm: manager sign-in', () => {
  it('opens the manager dashboard, not the practice game', async () => {
    wrap()
    signInAsManager()
    await waitFor(() => expect(m.push).toHaveBeenCalledWith('/dashboard'))
    expect(m.signIn).toHaveBeenCalledWith({ email: 'mgr@example.com', password: 'secret1' })
  })

  it('still honours an explicit ?redirect= target', async () => {
    m.params = new URLSearchParams('tab=manager&redirect=/dashboard/report')
    wrap()
    signInAsManager()
    await waitFor(() => expect(m.push).toHaveBeenCalledWith('/dashboard/report'))
  })
})
