// @vitest-environment jsdom
// A manager's voice note about a company doctor is transcribed in the app language: without it,
// Whisper auto-detects and short Arabic notes come back as English (or garbled) text.
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LanguageProvider } from '@/lib/i18n'

vi.mock('@/hooks/useAudioRecorder', () => ({
  useAudioRecorder: () => ({
    previewUrl: 'blob:note', start: async () => true, stop: async () => {}, abort: () => {}, discard: () => {},
    take: () => ({ blob: new Blob(['x'], { type: 'audio/webm' }) }),
  }),
}))
import CompanyDoctorsPanel from './CompanyDoctorsPanel'

let sent: FormData | null = null
beforeEach(() => {
  sent = null
  vi.stubGlobal('React', React)
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { body?: unknown }) => {
    if (url === '/api/transcribe') { sent = init?.body as FormData; return { ok: true, json: async () => ({ text: 'ملاحظة' }) } }
    return { ok: true, json: async () => ({ profiles: [] }) }
  }))
})
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals() })

describe('company doctor voice note', () => {
  it('asks for Arabic transcription when the app is in Arabic', async () => {
    localStorage.setItem('styleshift_lang', 'ar')
    render(<CompanyDoctorsPanel reps={[]} />, { wrapper: LanguageProvider })
    fireEvent.click(await screen.findByText('＋ أنشئ طبيباً وأسنده'))
    fireEvent.click(await screen.findByText('حوّلها إلى ملاحظات مكتوبة'))
    await waitFor(() => expect(sent).not.toBeNull())
    expect(sent!.get('lang')).toBe('ar')
  })

  it('asks for English transcription when the app is in English', async () => {
    render(<CompanyDoctorsPanel reps={[]} />, { wrapper: LanguageProvider })
    fireEvent.click(await screen.findByText('＋ Create and assign doctor'))
    fireEvent.click(await screen.findByText('Transcribe into notes'))
    await waitFor(() => expect(sent).not.toBeNull())
    expect(sent!.get('lang')).toBe('en')
  })
})
