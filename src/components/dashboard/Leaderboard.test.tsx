// @vitest-environment jsdom
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import Leaderboard from './Leaderboard'
import { LanguageProvider } from '@/lib/i18n'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('Leaderboard on a phone', () => {
  it('puts the wide six-column table in its own sideways scroller, so the page itself stays phone-width', () => {
    vi.stubGlobal('React', React)
    const rep = { id: 'r1', display_name: 'Ali', xp: 120, avg_accuracy: 80, total_sessions: 3, last_visit: null, flag: false, sps_top_key: null, sps_compliance_level: null }
    render(<Leaderboard reps={[rep] as never} />, { wrapper: LanguageProvider })
    const table = screen.getByText('Ali').closest('[style*="min-width"]') as HTMLElement
    expect(table.style.minWidth).toBe('600px')
    expect((table.parentElement as HTMLElement).style.overflowX).toBe('auto')
  })
})
