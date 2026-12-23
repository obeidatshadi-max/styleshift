import { describe, expect, it } from 'vitest'
import { analyzeRepTurn, moodShift, nextPhysicianState } from './behavior'
import type { PhysicianState } from '@/lib/voice-partner-core'

const state: PhysicianState = { trust: 50, skepticism: 50, engagement: 50, timePressure: 30 }
const after = (text: string, from = state) => moodShift(from, nextPhysicianState(from, analyzeRepTurn(text)))

describe('moodShift', () => {
  it('reads an open question as more open, in English and Arabic', () => {
    expect(after('What worries you most about this treatment?')).toBe('more_open')
    expect(after('\u0634\u0646\u0648 \u0623\u0643\u062b\u0631 \u0634\u064a \u064a\u0642\u0644\u0642\u0643 \u0628\u0647\u0630\u0627 \u0627\u0644\u0639\u0644\u0627\u062c\u061f')).toBe('more_open')
  })
  it('reads a long speech, and "I understand, but", as more guarded', () => {
    expect(after(Array(140).fill('word').join(' '))).toBe('more_guarded')
    expect(after('I understand, but our product is better.')).toBe('more_guarded')
  })
  it('stays steady on a plain statement or a small move', () => {
    expect(after('Our product is available now.')).toBe('steady')
    expect(moodShift(state, { ...state, trust: 51, engagement: 52 })).toBe('steady')
  })
  it('says nothing when a state is missing or cannot move further', () => {
    expect(moodShift(null, state)).toBe('steady')
    const best = { trust: 100, skepticism: 0, engagement: 100, timePressure: 30 }
    expect(after('What worries you most about this treatment?', best)).toBe('steady')
  })
})
