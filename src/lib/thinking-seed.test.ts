import { describe, expect, it } from 'vitest'
import { buildSeed, INTRO_TABLE_PROMPTS, SKILLS, seedInsertSql } from './thinking-seed'

// Written from the prompt before the bank: 9 skills x (S, H, W1-W5, P1-P3) = 90,
// + 2 intro-table prompts that differ (03, 05), + 1 extra scenario, + 1 trainer feedback example,
// + 1 D base situation, + 4 D contexts, + 5 registers = 104.
const EXPECTED = 104

describe('thinking seed bank', () => {
  const seed = buildSeed()
  const byId = new Map(seed.map(i => [i.id, i]))

  it('has the expected number of rows with unique stable ids', () => {
    expect(seed).toHaveLength(EXPECTED)
    expect(new Set(seed.map(i => i.id)).size).toBe(EXPECTED)
    for (const i of seed) expect(i.id).toMatch(/^[A-Z0-9-]{1,16}$/)
  })

  it('has S, H, W1-W5 and P1-P3 for every skill', () => {
    SKILLS.forEach((s, k) => {
      const n = String(k + 1).padStart(2, '0')
      for (const c of ['S', 'H', 'W1', 'W2', 'W3', 'W4', 'W5', 'P1', 'P2', 'P3']) {
        const i = byId.get(`${n}-${c}`)
        expect(i?.skill, `${n}-${c}`).toBe(s)
        expect(i?.intended_skill).toBe(s)
        expect(i?.text_ar.length).toBeGreaterThan(5)
      }
    })
  })

  it('links intro-table prompts: new rows only where the wording differs', () => {
    expect([...byId.keys()].filter(id => id.endsWith('-ALT')).sort()).toEqual(['03-ALT', '05-ALT'])
    for (const p of INTRO_TABLE_PROMPTS) expect(seed.some(i => i.skill === p.skill && i.text_ar === p.text)).toBe(true)
    expect(byId.get('02-P1')!.source_note).toContain('introductory table')
    expect(byId.get('03-ALT')!.linked_to).toContain('03-P1')
    expect(byId.get('03-P1')!.linked_to).toContain('03-ALT')
  })

  it('keeps near duplicates as linked rows in both directions', () => {
    expect(byId.get('06-W5')!.linked_to).toContain('06-P2')
    expect(byId.get('06-P2')!.linked_to).toContain('06-W5')
  })

  it('keeps source wording and puts review revisions beside it', () => {
    const w2 = byId.get('01-W2')!
    expect(w2.text_ar).toBe('دكتور، للزحمة عليك، تكدر تنطيني مثال؟')
    expect(w2.suggested_revision).toBe('دكتور، إذا ماكو زحمة عليك، تكدر تنطيني مثال؟')
    expect(w2.flags).toEqual(['uncertain_wording'])
    expect(byId.get('07-W3')!.flags).toContain('evidence_seeking')
    expect(byId.get('08-W2')!.flags).toContain('potentially_leading')
    expect(byId.get('09-W1')!.flags).toContain('statement_not_question')
  })

  it('keeps style labels and sample answers in trainer-only meta, and the feedback example trainer-only', () => {
    for (const id of ['D1', 'D2', 'D3', 'D4']) {
      const d = byId.get(id)!
      expect(d.meta?.style_hypothesis).toBeTruthy()
      expect(d.text_ar).not.toMatch(/Driver|Analytical|Amiable|Expressive/)
      expect(d.text_ar_f).toContain('الدكتورة')
    }
    expect(byId.get('03-FB')!.trainer_only).toBe(true)
    // Every feminine variant was AI-drafted and says so.
    for (const i of seed.filter(x => x.text_ar_f)) expect(i.flags, i.id).toContain('ai_drafted_feminine')
    expect(byId.get('R4')!.meta?.note).toContain('finish')
  })

  it('is deterministic and the SQL is re-runnable', () => {
    expect(JSON.stringify(buildSeed())).toBe(JSON.stringify(seed))
    expect(seedInsertSql()).toMatch(/on conflict \(id\) do nothing;$/)
  })
})
