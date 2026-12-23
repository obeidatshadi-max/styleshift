// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { createElement } from 'react'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { ConversationReport } from './ConversationReport'
import { LanguageProvider } from '@/lib/i18n'
import type { ConversationReport as Report } from '@/schemas/conversationReport'

afterEach(() => cleanup())

function minimalReport(overrides: Partial<Report> = {}): Report {
  return {
    reportSchemaVersion: 1, sessionType: 'human_partner', transcriptVersion: 1, scoringConfigVersion: null,
    generatedAt: '2026-09-24T09:00:00.000Z',
    visitSummary: { sessionType: 'human_partner', objective: null, summary: 'Short intro visit.', objectiveStatus: 'insufficient_evidence', objectiveStatusReason: 'No objective was supplied for this session.', evidence: [] },
    customerUnderstanding: { needs: [], concerns: [], decisionCriteria: [], openQuestions: [] },
    performance: [], criticalMoments: [], voiceMeasurements: [], commitments: [],
    coachingPriority: { behavior: 'Ask before pitching', evidence: [{ segmentIndex: 0, speakerRole: 'rep', quote: 'Let me tell you about our product.' }], betterPhrase: 'What matters most to you today?', practiceExercise: 'Practice one open question.', successLooksLike: 'Customer answers with a need.' },
    strength: { behavior: 'Stayed on time', evidence: [] },
    socialStyle: { customer: { subject: 'customer', strongestSignals: [], possibleStyle: null, mixedEvidenceNote: null, alternativeExplanation: null, savedProfile: null, profileDrift: false, isSimulationSetting: false }, rep: { subject: 'rep', strongestSignals: [], possibleStyle: null, mixedEvidenceNote: null, alternativeExplanation: null, savedProfile: null, profileDrift: false, isSimulationSetting: false }, adaptation: [], signalChanges: [], coachingCard: null },
    qualityFlags: [],
    ...overrides,
  }
}

function renderShort(props: { report: Report; outdated: boolean; action?: React.ReactNode }) {
  return render(createElement(LanguageProvider, null, createElement(ConversationReport, props)))
}
/** Every section open: most tests check a section, not the fold. */
function renderReport(props: { report: Report; outdated: boolean; audioAvailable?: boolean }) {
  return render(createElement(LanguageProvider, null, createElement(ConversationReport, { ...props, expanded: true })))
}

describe('ConversationReport', () => {
  it('opens with the strength, one improvement and the next step, and folds the rest', () => {
    renderShort({ report: minimalReport(), outdated: false, action: createElement('button', null, 'Practise this') })
    const order = ['Stayed on time', 'Ask before pitching', 'Practise this', 'Show the full report'].map(x => screen.getByText(x))
    for (let i = 1; i < order.length; i++) expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByText('Short intro visit.')).toBeNull()
    fireEvent.click(screen.getByText('Show the full report'))
    expect(screen.getByText('Short intro visit.')).toBeTruthy()
    fireEvent.click(screen.getByText('Hide the full report'))
    expect(screen.queryByText('Short intro visit.')).toBeNull()
  })
  it('keeps the goal result and the warnings outside the fold', () => {
    const base = minimalReport()
    renderShort({ report: { ...base, qualityFlags: ['short_session'], visitSummary: { ...base.visitSummary, objective: 'Agree a trial', objectiveStatus: 'partial', objectiveStatusReason: 'A date was not set.' } }, outdated: true })
    expect(screen.getByText('A date was not set.')).toBeTruthy()
    expect(screen.getByTestId('report-outdated-banner')).toBeTruthy()
    expect(screen.getByTestId('report-short-session-banner')).toBeTruthy()
  })
  it('shows the contextual question and uncertainty without inventing a response', () => {
    renderReport({ outdated: false, report: minimalReport({ momentUnderstanding: {
      evidence: { segmentIndex: 0, speakerRole: 'counterpart', quote: 'It is the same as the others.' },
      possibleMeanings: ['A meaningful difference may be unclear.'], missingContext: 'The comparison criteria are unknown.',
      clarifyingQuestion: 'Which difference matters most?', subsequentResponse: null,
    } }) })
    expect(screen.getByRole('region', { name: 'Understand this moment' })).toBeTruthy()
    expect(screen.getByText('Which difference matters most?')).toBeTruthy()
    expect(screen.getByText('The comparison criteria are unknown.')).toBeTruthy()
    expect(screen.getByText('The doctor did not say anything after this.')).toBeTruthy()
  })
  it('shows vague doctor statements with the rep reply and a precision question', () => {
    renderReport({ outdated: false, report: minimalReport({ vagueStatements: [{
      evidence: { segmentIndex: 0, speakerRole: 'counterpart', quote: 'Patients do not like it.' },
      pattern: 'unspecified_referent', precisionQuestion: 'Which patients have you seen stop?',
      repReply: { segmentIndex: 1, speakerRole: 'rep', quote: 'Our product is very well tolerated.' },
    }] }) })
    expect(screen.getByRole('region', { name: 'Unclear statements to ask about' })).toBeTruthy()
    expect(screen.getByText('No specific person or thing')).toBeTruthy()
    expect(screen.getByText('Which patients have you seen stop?')).toBeTruthy()
    expect(screen.getByText(/Our product is very well tolerated/)).toBeTruthy()
  })
  it('labels quoted speakers as Doctor or You, never the raw role names', () => {
    renderReport({ outdated: false, report: minimalReport({ vagueStatements: [{
      evidence: { segmentIndex: 0, speakerRole: 'counterpart', quote: 'Patients do not like it.' },
      pattern: 'unspecified_referent', precisionQuestion: 'Which patients have you seen stop?',
      repReply: { segmentIndex: 1, speakerRole: 'rep', quote: 'Our product is very well tolerated.' },
    }] }) })
    const text = document.body.textContent ?? ''
    expect(text).toContain('— Doctor')
    expect(text).toContain('— You')
    expect(text).not.toMatch(/— (counterpart|rep)\b/)
  })
  it('keeps older saved reports readable without the optional card', () => {
    renderReport({ report: minimalReport(), outdated: false })
    expect(screen.queryByRole('region', { name: 'Understand this moment' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Unclear statements to ask about' })).toBeNull()
  })
  it('renders the visit summary without inventing an objective when none was supplied', () => {
    renderReport({ report: minimalReport(), outdated: false })
    expect(screen.getByText('Short intro visit.')).toBeTruthy()
    // Not setting a goal is allowed, so the report must not open by calling it missing.
    expect(screen.queryByText(/goal:/i)).toBeNull()
    expect(screen.queryByText('No objective was supplied for this session.')).toBeNull()
  })
  it('does not mark the doctor’s last question as badly answered when the rep had no turn left', () => {
    const line = (quote: string, speakerRole: 'rep' | 'counterpart', segmentIndex: number) => ({ segmentIndex, speakerRole, quote })
    renderReport({ report: minimalReport({ answerFit: [
      { evidence: line('Is it safe?', 'counterpart', 0), kind: 'knowledge', repReply: line('Trust me.', 'rep', 1), suggestion: 'Give the source.' },
      { evidence: line('Where are the numbers?', 'counterpart', 2), kind: 'knowledge', repReply: null, suggestion: 'Bring them.' },
    ] }), outdated: false })
    expect(screen.getByText('Give the source.')).toBeTruthy()
    expect(screen.queryByText('Bring them.')).toBeNull()
  })
  it('shows an outdated banner when outdated=true', () => {
    renderReport({ report: minimalReport(), outdated: true })
    expect(screen.getByTestId('report-outdated-banner')).toBeTruthy()
  })
  it('never renders a playback control for a segment with no startMs', () => {
    const report = minimalReport({
      coachingPriority: { behavior: 'x', evidence: [{ segmentIndex: 0, speakerRole: 'rep', quote: 'no audio here' }], betterPhrase: 'y', practiceExercise: 'z', successLooksLike: 'w' },
    })
    renderReport({ report, outdated: false, audioAvailable: false })
    expect(screen.queryByRole('button', { name: /play/i })).toBeNull()
  })
  it('renders only voice measurements marked available', () => {
    const report = minimalReport({
      voiceMeasurements: [
        { metric: 'speaking_rate', value: 132, unit: 'wpm', explanation: 'Visible measurement.', available: true },
        { metric: 'pauses', value: 4, unit: 'count', explanation: 'Hidden measurement.', available: false },
      ],
    })
    renderReport({ report, outdated: false })
    // Voice measurements render inside a collapsed-by-default accordion —
    // open it first, same as a rep would tap it in the real UI.
    fireEvent.click(screen.getByText('Voice measurements'))
    expect(screen.getByText('Visible measurement.')).toBeTruthy()
    expect(screen.queryByText('Hidden measurement.')).toBeNull()
  })
})
