import { describe, it, expect } from 'vitest'
import { createEmptySession } from '@/schemas/session/factory'
import type { StyleShiftSession } from '@/schemas/session'
import type { StyleKey } from '@/types/game'
import { IRAQI_OBJECTION_LINES, dominantStyle, realObjectionVoiceLine } from './iraqi-objection-voice'
import { buildDoctorOpeningPrompt, personaBlock } from '@/agents/doctor/prompt'

const state = { trust: 50, skepticism: 50, engagement: 50, timePressure: 30 }
const STYLE_NAMES = /driver|expressive|amiable|analytical/i

function session(opts: { lang?: 'en' | 'ar'; weights?: Record<StyleKey, number>; unknown?: boolean; focus?: boolean; id?: string } = {}): StyleShiftSession {
  const s = createEmptySession(opts.id ?? 'sess-1', 'rep-1')
  s.lang = opts.lang ?? 'ar'
  s.socialStyle = {
    ...s.socialStyle,
    weights: opts.weights ?? { driver: 10, expressive: 20, amiable: 10, analytical: 60 },
    source: opts.unknown ? 'unknown' : 'weighted',
  }
  if (opts.focus) s.learningObjectives = [{ label: 'busy doctor at the door' }] as StyleShiftSession['learningObjectives']
  return s
}

describe('curated Iraqi objection lines', () => {
  it('has lines for every style', () => {
    for (const lines of Object.values(IRAQI_OBJECTION_LINES)) expect(lines.length).toBeGreaterThanOrEqual(3)
  })

  it('contains no brand names, Latin text or numbers', () => {
    for (const line of Object.values(IRAQI_OBJECTION_LINES).flat()) {
      expect(line).not.toMatch(/[A-Za-z0-9٠-٩]/)
    }
  })
})

describe('dominantStyle', () => {
  it('picks the strongest style', () => {
    expect(dominantStyle({ driver: 1, expressive: 5, amiable: 2, analytical: 0 }, 'weighted')).toBe('expressive')
  })
  it('breaks ties in a fixed order', () => {
    expect(dominantStyle({ driver: 0, expressive: 0, amiable: 5, analytical: 5 }, 'weighted')).toBe('amiable')
  })
  it('returns null for unknown or empty weights', () => {
    expect(dominantStyle({ driver: 5, expressive: 0, amiable: 0, analytical: 0 }, 'unknown')).toBeNull()
    expect(dominantStyle({ driver: 0, expressive: 0, amiable: 0, analytical: 0 }, 'weighted')).toBeNull()
  })
})

describe('realObjectionVoiceLine', () => {
  it('is empty for English or no style', () => {
    expect(realObjectionVoiceLine('driver', 'en', 'x')).toBe('')
    expect(realObjectionVoiceLine(null, 'ar', 'x')).toBe('')
  })

  it('gives the same lines for the same seed and only lines of that style', () => {
    const a = realObjectionVoiceLine('analytical', 'ar', 'seed-42')
    expect(a).toBe(realObjectionVoiceLine('analytical', 'ar', 'seed-42'))
    const quoted = [...a.matchAll(/«([^»]+)»/g)].map(m => m[1])
    expect(quoted).toHaveLength(3)
    for (const q of quoted) expect(IRAQI_OBJECTION_LINES.analytical).toContain(q)
  })

  it('never names a style', () => {
    expect(realObjectionVoiceLine('driver', 'ar', 'x')).not.toMatch(STYLE_NAMES)
  })
})

describe('AI Doctor persona', () => {
  it('adds real Iraqi wording for Arabic sessions with a known style', () => {
    const p = personaBlock(session())
    expect(p).toContain('How real Iraqi doctors')
    const quoted = [...p.matchAll(/«([^»]+)»/g)].map(m => m[1])
    for (const q of quoted) expect(IRAQI_OBJECTION_LINES.analytical).toContain(q)
  })

  it('stays the same across turns of one session', () => {
    expect(personaBlock(session())).toBe(personaBlock(session()))
  })

  it('is left out for English and for an unknown style', () => {
    expect(personaBlock(session({ lang: 'en' }))).not.toContain('How real Iraqi doctors')
    expect(personaBlock(session({ unknown: true }))).not.toContain('How real Iraqi doctors')
  })

  it('does not put style names in the persona block', () => {
    expect(personaBlock(session())).not.toMatch(STYLE_NAMES)
  })

  it('keeps the practice focus in charge of the opening', () => {
    const prompt = buildDoctorOpeningPrompt(session({ focus: true }), state)
    expect(prompt).toContain('How real Iraqi doctors')
    expect(prompt).toContain('Your opening must create the situation described in the practice context above')
  })
})
