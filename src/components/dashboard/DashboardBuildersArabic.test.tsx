// @vitest-environment jsdom
// The setup builders, the team report and the recognition page in Arabic. Each builder gets one
// record written in Arabic from a mocked API, so any English word left on screen is app text that
// was not translated. Brand and file-format names below are allowed.
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LanguageProvider } from '@/lib/i18n'
import { buildImprovementReport, type PracticeRecord } from '@/lib/improvement'
import type { BoardRow, FollowupView } from '@/lib/improvement/server'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

import ScenarioEditorPanel from './ScenarioEditorPanel'
import KeyMessagePanel from './KeyMessagePanel'
import CompanyDoctorsPanel from './CompanyDoctorsPanel'
import ImprovementBoardPanel from './ImprovementBoardPanel'
import KnowledgePackPanel from './KnowledgePackPanel'
import MethodologyBuilderPanel from './MethodologyBuilderPanel'
import SimScenarioBuilderPanel from './SimScenarioBuilderPanel'
import CertificationPanel from './CertificationPanel'
import TeamReportView from './TeamReportView'
import RecognitionView from './RecognitionView'

const ALLOWED = new Set(['Ali', 'Sara', 'StyleShift', 'XP', 'PNG', 'PDF', 'SPIN', 'v', 'psychologytobusiness', 'com', 'Dr', 'Kareem',
  // The card's monogram is the rep's initial.
  'A'])
// Words on screen only: the print stylesheet inside a page is not text a reader sees.
const latinWords = (root: HTMLElement) => {
  const copy = root.cloneNode(true) as HTMLElement
  copy.querySelectorAll('style').forEach(el => el.remove())
  // Join text nodes with spaces, so two adjacent names (select options, a monogram) stay two words.
  const parts: string[] = []
  const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) parts.push(walker.currentNode.textContent ?? '')
  return (parts.join(' ').match(/[A-Za-z]+/g) ?? []).filter(w => !ALLOWED.has(w))
}
const shows = (root: HTMLElement, text: string) => waitFor(() => expect(root.textContent).toContain(text))

const now = new Date().toISOString()
const reps = [{ id: 'r1', name: 'Ali' }, { id: 'r2', name: 'Sara' }]
const source = { title: 'النشرة', type: 'label', reference: 'القسم ٤' }

const API: Record<string, unknown> = {
  '/api/scenarios': [{ id: 's1', company_id: 'c', created_by: 'm', style: 'driver', name: 'سيناريو', crisis: 'أزمة', q: 'سؤال',
    opts: [{ t: 'خيار', r: 'win', why: 'سبب' }, { t: 'خيار٢', r: 'escalate', why: 'سبب' }], category: 'price', status: 'draft',
    approved_by: null, approved_at: null, created_at: now }],
  '/api/key-messages': { role: 'manager', reps, messages: [{ id: 'k1', text: 'رسالة أساسية', mode: 'written', versions: null,
    dueDate: '2030-01-01', total: 2, completed: 1, shared: [{ repName: 'Ali', style: 'driver', text: 'نص', createdAt: now, spoken: true }] }] },
  '/api/company-doctors': { profiles: [{ id: 'd1', name: 'Dr Kareem', source_notes: 'ملاحظات', assignedReps: [{ id: 'r1', name: 'Ali' }] }] },
  '/api/knowledge-packs': [{ id: 'p1', companyId: 'c', status: 'draft', createdAt: now, name: 'حزمة', productName: 'منتج', version: 1,
    items: [{ id: 'i1', kind: 'efficacy', text: { ar: 'نص' }, sources: [source], status: 'approved', arabicReviewed: true, topics: ['كلى'] }] }],
  '/api/methodologies': [{ id: 'm1', companyId: 'c', status: 'active', createdAt: now, name: 'منهجيتنا', version: 2, terminology: {}, dimensionTerms: {},
    stages: [{ id: 'st1', order: 1, name: { ar: 'الافتتاح' }, description: { ar: 'وصف' }, optional: false, expectedBehaviors: ['open_question'],
      prohibitedBehaviors: ['interruption'], requiredEvidence: [], weight: 1, coachingPrompts: [] }] }],
  '/api/sim-scenarios': [{ id: 'x1', companyId: 'c', status: 'approved', createdBy: 'm', createdAt: now, name: 'طبيب متشكك', description: '',
    therapeuticArea: 'القلب', knowledgePackId: 'p1', productName: null,
    physician: { specialty: 'cardiology', seniority: 'consultant', style: 'analytical', relationshipStage: 'early', adoptionAttitude: 'cautious' },
    mainConcerns: ['السلامة'], hiddenConcern: null, competitorSituation: null, patientPopulation: null, visitPurpose: 'تعريف',
    learningObjectives: ['اسأل أولاً'], expectedCompetencies: ['discovery'], difficulty: 'skeptical', language: 'ar', arabicVariant: 'iraqi',
    availableTimeMin: 5, desiredNextStep: 'مراجعة', requiredObjections: [], optionalObjections: [{ type: 'indifference', text: null }],
    scoringCriteria: [{ behavior: 'open_question', emphasis: 'focus' }], coachInstructions: null }],
  '/api/sim-scenarios/x1/assign': [{ id: 'a1', assigneeRepId: null }, { id: 'a2', assigneeRepId: 'r1' }],
}

const day = (n: number) => new Date(Date.UTC(2026, 9, 1 + n, 9)).toISOString()
const records: PracticeRecord[] = [62, 60, 61, 59, 45, 44, 43, 42, 55, 58].map((v, i) => ({
  id: `s${i}`, at: day(i), source: 'ai_doctor', scenarioKey: 'doubt', criticalMoments: 3,
  metrics: { open_question_ratio: v, adaptation_score: 60 + (i % 3) },
}))
const followup: FollowupView = {
  id: 'f1', repId: 'r1', companyId: 'c', createdBy: 'm', metricKey: 'open_question_ratio', source: 'ai_doctor',
  drillKind: 'precision_drill', objectionType: null, clearStep: 'clarify', baselineValue: 43.5, baselineN: 4,
  note: 'ملاحظة', dueDate: '2020-01-01', acknowledgedAt: null, closedAt: null, createdAt: day(7.5),
}
const board: BoardRow[] = [{ repId: 'r1', name: 'Ali', followups: [followup],
  report: buildImprovementReport({ records, followups: [followup], checks: [], now: new Date(day(13)) }) }]

const certOverview = {
  windowDays: 90,
  reps: [{ id: 'r1', name: 'Ali', evidence: { gameSessions: 12, gameAccuracy: 80, voiceSessions: 1, voiceWinRate: null, adaptation: null } },
    { id: 'r2', name: 'Sara', evidence: { gameSessions: 1, gameAccuracy: 40, voiceSessions: 0, voiceWinRate: null, adaptation: null } }],
  certificates: [{ id: 'c1', repId: 'r1', repName: 'Ali', program: 'جاهز للميدان', criteriaMet: false, exceptionReason: 'سبب', verifyCode: 'abc',
    issuedAt: now, revokedAt: now, revokeReason: 'سبب' }],
  audit: [{ id: 1, actor: null, action: 'certification.issued', details: { program: 'جاهز', rep_name: 'Ali', exception_reason: 'سبب' }, at: now },
    { id: 2, actor: 'Sara', action: 'certification.revoked', details: { program: 'جاهز', rep_name: 'Ali', reason: 'سبب' }, at: now }],
}

function Builders() {
  return (
    <div>
      <ScenarioEditorPanel />
      <KeyMessagePanel />
      <CompanyDoctorsPanel reps={reps} />
      <ImprovementBoardPanel initial={board} />
      <KnowledgePackPanel />
      <MethodologyBuilderPanel />
      <SimScenarioBuilderPanel reps={reps} />
      <CertificationPanel initial={certOverview as never} />
    </div>
  )
}

beforeEach(() => {
  vi.stubGlobal('React', React)
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const body = API[url]
    return { ok: body !== undefined, status: body === undefined ? 404 : 200, json: async () => body ?? null }
  }))
})
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals() })

const renderArabic = async (ui: React.ReactElement) => {
  localStorage.setItem('styleshift_lang', 'ar')
  const r = render(ui, { wrapper: LanguageProvider })
  await waitFor(() => expect(document.documentElement.dir).toBe('rtl'))
  return r
}

describe('setup builders in Arabic', () => {
  it('list views show no English words', async () => {
    const { container } = await renderArabic(<Builders />)
    await shows(container, 'حزمة')
    await shows(container, 'منهجيتنا')
    await shows(container, 'طبيب متشكك')
    await shows(container, 'رسالة أساسية')
    fireEvent.click(screen.getByText('معاينة'))
    fireEvent.click(screen.getByText('إسناد'))
    await screen.findByText('الشركة كلها', { selector: 'span' })
    expect(latinWords(container)).toEqual([])
  })

  it('the new-item forms show no English words', async () => {
    const { container } = await renderArabic(<Builders />)
    await shows(container, 'حزمة')
    for (const label of ['+ حزمة معرفة جديدة', '+ منهجية جديدة', '+ سيناريو جديد']) fireEvent.click(await screen.findByText(label))
    fireEvent.click(screen.getByText('خيارات أكثر ▼'))
    fireEvent.click(screen.getAllByText('امنحها استثناءً…')[0])
    expect(latinWords(container)).toEqual([])
  })

  it('keeps the builders in English when the app is in English', async () => {
    const { container } = render(<Builders />, { wrapper: LanguageProvider })
    await shows(container, 'حزمة')
    expect(container.textContent).toContain('+ New knowledge pack')
    expect(container.textContent).toContain('+ New methodology')
    expect(container.textContent).toContain('Issued certificates')
    expect(container.textContent).not.toContain('الشهادات الممنوحة')
  })
})

describe('manager setup details in Arabic', () => {
  it('a shared key message attempt says it was spoken', async () => {
    const { container } = await renderArabic(<KeyMessagePanel />)
    fireEvent.click(await screen.findByText('اعرض التفاصيل'))
    await shows(container, '🎤 منطوقة (نص مفرّغ)')
  })

  it('a rejected knowledge pack save shows the server errors in Arabic', async () => {
    const base = (globalThis.fetch as unknown) as (url: string) => Promise<unknown>
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { method?: string }) => init?.method === 'POST'
      ? { ok: false, status: 400, json: async () => ({ errors: ['productName: is required', 'items[0].sources[0].title: is required'] }) }
      : base(url)))
    const { container } = await renderArabic(<KnowledgePackPanel />)
    fireEvent.click(await screen.findByText('+ حزمة معرفة جديدة'))
    fireEvent.click(screen.getByText('احفظ المسودة'))
    await shows(container, 'اسم المنتج: مطلوب')
    await shows(container, 'البنود 1 › المصادر 1 › العنوان: مطلوب')
    expect(container.textContent).not.toContain('is required')
  })
})

describe('report and recognition in Arabic', () => {
  const report = (
    <TeamReportView companyName="شركة" reps={[{ id: 'r1', name: 'Ali', xp: 1200, sessions: 5, accuracy: 70, voice: 2, flag: true }]}
      levelAccuracy={[{ level: 1, title: 'Style Scan', avg: 80 }, { level: 2, title: 'Crisis Mode', avg: 0 }]}
      activity={[{ day: now.slice(0, 10), count: 3 }]} />
  )

  it('the team report shows no English words', async () => {
    const { container } = await renderArabic(report)
    expect(container.textContent).toContain('ترتيب الفريق')
    expect(latinWords(container)).toEqual([])
  })

  it('the recognition page shows no English words, with and without a top rep', async () => {
    const { container } = await renderArabic(<div>
      <RecognitionView companyName="شركة" top={{ name: 'Ali', avatarUrl: null, xp: 900 }} />
      <RecognitionView companyName="شركة" top={null} />
    </div>)
    expect(container.textContent).toContain('بطل StyleShift')
    expect(container.textContent).toContain('لم يُضف Ali صورة بعد')
    expect(latinWords(container)).toEqual([])
  })

  it('keeps the report and card in English when the app is in English', () => {
    const { container } = render(<div>{report}<RecognitionView companyName="Co" top={{ name: 'Ali', avatarUrl: null, xp: 900 }} /></div>, { wrapper: LanguageProvider })
    expect(container.textContent).toContain('← Back to dashboard')
    expect(container.textContent).toContain('StyleShift Champion')
    expect(container.textContent).toContain('Ali hasn’t added a photo yet')
    expect(container.textContent).toContain('1. Style Scan')
  })
})
