import { describe, expect, it } from 'vitest'
import { localizeServerErrors, serverErrorAr, UNKNOWN_ERROR_AR } from './server-errors-ar'
import { validateKnowledgePack } from '@/schemas/knowledge'
import { validateMethodology } from '@/schemas/methodology'
import { validateSimScenario } from '@/schemas/scenario'

const latin = (s: string) => s.match(/[A-Za-z]+/g) ?? []

describe('server errors in Arabic', () => {
  it('names the field and the problem', () => {
    expect(serverErrorAr('name: is required')).toBe('الاسم: مطلوب')
    expect(serverErrorAr('items[0].sources[1].title: must be at most 300 characters')).toBe('البنود 1 › المصادر 2 › العنوان: يجب ألا يزيد على 300 حرفاً')
    expect(serverErrorAr('stages: at least one stage needs weight > 0')).toBe('المراحل: تحتاج مرحلة واحدة على الأقل وزناً أكبر من صفر')
    expect(serverErrorAr('methodology not found')).toBe('لم يتم العثور على المنهجية.')
  })

  it('never shows English, even for unknown fields or messages', () => {
    expect(serverErrorAr('someNewField: must be shiny')).toBe('حقل: قيمة غير صالحة')
    expect(serverErrorAr('Something broke')).toBe(UNKNOWN_ERROR_AR)
  })

  it('leaves English screens unchanged', () => {
    expect(localizeServerErrors(['name: is required'], 'en')).toEqual(['name: is required'])
  })

  // Every error the real validators produce for an empty or broken body must come out with no Latin words.
  it.each([
    ['knowledge pack', () => validateKnowledgePack({ items: [{ kind: 'x', sources: [{}] }], language: 'fr' })],
    ['methodology', () => validateMethodology({ stages: [{ id: 'a', order: 1, weight: 0, optional: true }, { id: 'a', order: 1 }], terminology: { nope: 'x' } })],
    ['scenario', () => validateSimScenario({ language: 'en', arabicVariant: 'iraqi', requiredObjections: ['x'], difficulty: 9 })],
  ])('translates every %s validation error', (_name, run) => {
    const res = run() as { ok: boolean; errors?: string[] }
    expect(res.ok).toBe(false)
    expect(res.errors!.length).toBeGreaterThan(0)
    for (const e of localizeServerErrors(res.errors!, 'ar')) expect(latin(e), `${e}`).toEqual([])
  })
})
