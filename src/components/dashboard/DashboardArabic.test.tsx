// @vitest-environment jsdom
// The manager dashboard in Arabic, with every panel filled (the live QA team is empty, so only a test
// can show the rows). Any English word left in a panel fails the test; rep names, numbers and the few
// brand or method names below are allowed.
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, waitFor } from '@testing-library/react'
import { LanguageProvider } from '@/lib/i18n'
import { buildMastermindInsights } from '@/lib/mastermind-coach'
import type { RepBehavioralTrends } from '@/lib/behavioral-trends-dashboard'
import { SPS_PROFILES_EN } from '@/lib/sps-data'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

import { Panel, DashHeader, Kpis, InviteHint } from './DashChrome'
import WeeklyDigestPanel from './WeeklyDigestPanel'
import SharedByRepsPanel from './SharedByRepsPanel'
import TeamPulsePanel from './TeamPulse'
import LeagueBoardPanel from './LeagueBoardPanel'
import CoachingQueueAndAssign from './CoachingQueueAndAssign'
import RepPinPanel from './RepPinPanel'
import Leaderboard from './Leaderboard'
import SkillHeatmap from './SkillHeatmap'
import ActivityBar from './ActivityBar'
import VoicePracticePanel from './VoicePracticePanel'
import BehavioralTrendsPanel from './BehavioralTrendsPanel'

// Fixture names and words that are not English text: rep, team and doctor names, the method and
// brand names the Arabic text keeps on purpose, and the level marker.
const ALLOWED = new Set(['Ali', 'Sara', 'Omar', 'Hassan', 'ZZ', 'QA', 'Co', 'Rivals', 'Dr', 'Kareem', 'Gold', 'League',
  'STYLESHIFT', 'CLEAR', 'SPS', 'L', 'XP', 'pt',
  // The WhatsApp-message switch names the language it switches the message to.
  'EN'])
const latinWords = (text: string) => (text.match(/[A-Za-z]+/g) ?? []).filter(w => !ALLOWED.has(w))

const gravity = { overallSessionCount: 9, overallWinRate: 60, patterns: [{
  trigger: 'doubt' as const, metric: 'avgRepTurnLength' as const, sessionCount: 4, triggerAvg: 40, baselineAvg: 25,
  deviationPct: 60, winRate: 25, baselineWinRate: 60, winRateGapPts: 35,
}] }
const unused = [{ step: 'empathy' as const, provenContext: 'wrong_info' as const, provenRate: 80, provenSessionCount: 5,
  underusedContext: 'indifference' as const, underusedRate: 10, underusedSessionCount: 4 }]
const insights = buildMastermindInsights(gravity, unused)
const trends = new Map<string, RepBehavioralTrends>([['r1', { gravity, unusedResources: unused, mastermindInsights: insights }]])
const reps = [{ id: 'r1', name: 'Ali' }, { id: 'r2', name: 'Sara' }, { id: 'r3', name: null }]
const now = new Date().toISOString()

function Dashboard() {
  return (
    <div>
      <DashHeader ihia />
      <Kpis total={3} avgAccuracy={72} flagCount={1} />
      <Panel titleKey="dash.panel.thisWeek">
        <WeeklyDigestPanel companyName="ZZ QA Co" focusInsights={{ [insights[0].experiment.label]: insights[0] }} digest={{
          practiceThisWeek: 5, practiceLastWeek: 3, activeReps: 2, sharedThisWeek: 1, totalReps: 3,
          quietReps: ['Omar', 'Unnamed rep'], topFocus: { label: insights[0].experiment.label, count: 2 }, summary: 'English summary',
        }} />
      </Panel>
      <Panel titleKey="dash.panel.shared">
        <SharedByRepsPanel repNames={{ r1: 'Ali' }} items={[
          { id: 's1', kind: 'debrief', repId: 'r1', doctorName: 'Dr Kareem', practisedAt: now, sharedAt: now, summary: 'ملخص', priority: 'تركيز', nextStep: 'خطوة' },
          { id: 's2', kind: 'simulation' as never, repId: 'r9', doctorName: 'Dr Kareem', practisedAt: now, sharedAt: now, summary: 'ملخص', priority: null, nextStep: 'نجاح' },
        ]} />
      </Panel>
      <Panel titleKey="dash.panel.pulse">
        <TeamPulsePanel siteUrl="https://style-shift.netlify.app" pulse={{
          atRisk: [{ name: 'Ali', streak: 4 }] as never, inactive: [{ name: 'Omar', days: 5 }, { name: 'Hassan', days: null }],
          weekly: { sessions: 5, topRep: 'Ali', weakestLevel: 'Crisis Mode', weakestAvg: 55, assignmentDone: 1, assignmentTotal: 3 },
        }} />
      </Panel>
      <Panel titleKey="dash.panel.league">
        <LeagueBoardPanel board={{ leagueName: 'Gold League', selfRank: 1, selfTeamId: 'c1', teams: [
          { companyId: 'c1', name: 'ZZ QA Co', rank: 1, avgXp: 1200, repCount: 3, isSelf: true },
          { companyId: 'c2', name: 'Rivals', rank: 2, avgXp: 900, repCount: 5, isSelf: false },
        ] } as never} />
      </Panel>
      <CoachingQueueAndAssign reps={reps}
        queue={[{ rep_id: 'r1', name: 'Ali', avgAccuracy: 50, suggestedLevel: 2,
          flags: ['low_accuracy', 'inactive', 'assignment_overdue', 'no_voice_practice'],
          recommendedFocus: { objectionType: 'doubt', focusStep: 'listen', label: 'Practice Doubt objections, focusing on the Listen step' } }]}
        current={{
          assignment: { id: 'a1', company_id: 'c1', target_type: 'category', target_key: 'price', rep_ids: null, due_date: '2020-01-01', active: true, created_at: now },
          reps: [
            { rep_id: 'r1', name: 'Ali', completed_at: now, reply: { kind: 'doctor_session', session: { talk_ratio: 0.4, question_ratio: 0.3, active_listening_score: 7 } } },
            { rep_id: 'r2', name: 'Sara', completed_at: null, reply: null },
          ],
        } as never} />
      <Panel titleKey="dash.panel.pin">
        <RepPinPanel initial={[{ id: 'r1', name: 'Ali', kind: 'mobile', mobile: '07900000099' }, { id: 'r2', name: 'Sara', kind: 'email', mobile: null }]} />
      </Panel>
      <Panel titleKey="dash.panel.leaderboard">
        <Leaderboard reps={[
          { id: 'r1', display_name: 'Ali', xp: 650, avg_accuracy: 91, total_sessions: 12, last_visit: now.slice(0, 10), flag: false, sps_top_key: Object.keys(SPS_PROFILES_EN)[0], sps_compliance_level: 'elevated' },
          { id: 'r2', display_name: 'Sara', xp: 50, avg_accuracy: 40, total_sessions: 2, last_visit: null, flag: true, sps_top_key: null, sps_compliance_level: null },
        ] as never} />
      </Panel>
      <Panel titleKey="dash.panel.heatmap">
        <SkillHeatmap levelAccuracy={[{ level: 1, title: 'Style Scan', avg: 92 }, { level: 2, title: 'Crisis Mode', avg: 55 }, { level: 3, title: 'Drive Decoder', avg: 0 }, { level: 4, title: 'The Formulary', avg: 75 }]} />
      </Panel>
      <Panel titleKey="dash.panel.activity">
        <ActivityBar activity={[{ day: now.slice(0, 10), count: 3 }]} />
      </Panel>
      <Panel titleKey="dash.panel.voice">
        <VoicePracticePanel reps={reps} stats={{
          totalSessions: 4, totalErrors: 1,
          byMode: (['objection', 'opening', 'question', 'fab', 'closing'] as const).map(mode => ({ mode, sessionsCompleted: 1, errorEvents: 0 })),
          byLang: [{ lang: 'ar', sessionsCompleted: 3, errorEvents: 1 }, { lang: 'en', sessionsCompleted: 1, errorEvents: 0 }],
          byRep: new Map([['r1', { sessionsCompleted: 3, lastPracticed: now }], ['r2', { sessionsCompleted: 1, lastPracticed: now }]]),
        } as never} />
      </Panel>
      <Panel titleKey="dash.panel.trends">
        <BehavioralTrendsPanel reps={reps} trendsByRep={trends} />
      </Panel>
      <Panel titleKey="dash.panel.invite"><InviteHint /></Panel>
      <Panel titleKey="dash.panel.scenarios" englishOnly><p>English builder body</p></Panel>
    </div>
  )
}

beforeEach(() => { vi.stubGlobal('React', React) })
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals() })

describe('manager dashboard in Arabic', () => {
  it('shows no English words outside the panels marked English-only', async () => {
    localStorage.setItem('styleshift_lang', 'ar')
    const { container } = render(<Dashboard />, { wrapper: LanguageProvider })
    await waitFor(() => expect(document.documentElement.dir).toBe('rtl'))
    // Drop the one panel that says it is still English, and the toggle that names the other language.
    container.querySelectorAll('[lang="en"]').forEach(el => el.remove())
    container.querySelectorAll('button[aria-label="Switch language"]').forEach(el => el.remove())
    const leftovers = latinWords(container.textContent ?? '')
    expect(leftovers).toEqual([])
    expect(container.textContent).toContain('لوحة المدير')
    expect(container.textContent).toContain('هذا القسم بالإنجليزية حالياً.')
  })

  it('keeps the English dashboard in English', async () => {
    const { container } = render(<Dashboard />, { wrapper: LanguageProvider })
    expect(container.textContent).toContain('Manager Dashboard')
    expect(container.textContent).toContain('Streaks at risk today')
    expect(container.textContent).not.toContain('لوحة المدير')
    expect(container.textContent).not.toContain('هذا القسم بالإنجليزية')
  })
})
