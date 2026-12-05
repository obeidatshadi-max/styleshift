import { getAuthUser } from '@/lib/auth-user'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase-server'
import { getTeamStatsForUser } from '@/lib/team-stats'
import { getAssignmentForManager } from '@/lib/assignments'
import { getTeamPulse } from '@/lib/team-pulse'
import Leaderboard from '@/components/dashboard/Leaderboard'
import SkillHeatmap from '@/components/dashboard/SkillHeatmap'
import ActivityBar from '@/components/dashboard/ActivityBar'
import TeamPulsePanel from '@/components/dashboard/TeamPulse'
import LeagueBoardPanel from '@/components/dashboard/LeagueBoardPanel'
import { getLeagueBoard } from '@/lib/leagues'
import VoicePracticePanel from '@/components/dashboard/VoicePracticePanel'
import { getVoiceStats } from '@/lib/voice-stats'
import CoachingQueueAndAssign from '@/components/dashboard/CoachingQueueAndAssign'
import { getCoachingQueue } from '@/lib/coaching-queue'
import ScenarioEditorPanel from '@/components/dashboard/ScenarioEditorPanel'
import SimScenarioBuilderPanel from '@/components/dashboard/SimScenarioBuilderPanel'
import { scenarioBuilderEnabled } from '@/lib/sim-scenarios'
import { keyMessageEnabled } from '@/lib/key-message'
import KeyMessagePanel from '@/components/dashboard/KeyMessagePanel'
import MethodologyBuilderPanel from '@/components/dashboard/MethodologyBuilderPanel'
import { methodologyBuilderEnabled } from '@/lib/methodologies'
import KnowledgePackPanel from '@/components/dashboard/KnowledgePackPanel'
import { knowledgePacksEnabled } from '@/lib/knowledge-packs'
import RepPinPanel from '@/components/dashboard/RepPinPanel'
import CertificationPanel from '@/components/dashboard/CertificationPanel'
import { certificationEnabled } from '@/lib/certification'
import BehavioralTrendsPanel from '@/components/dashboard/BehavioralTrendsPanel'
import ImprovementBoardPanel from '@/components/dashboard/ImprovementBoardPanel'
import CompanyDoctorsPanel from '@/components/dashboard/CompanyDoctorsPanel'
import { getBehavioralTrendsForReps } from '@/lib/behavioral-trends-dashboard'
import WeeklyDigestPanel from '@/components/dashboard/WeeklyDigestPanel'
import SharedByRepsPanel from '@/components/dashboard/SharedByRepsPanel'
import { getSharedItems } from '@/lib/manager-share'
import { Panel, DashHeader, Kpis, InviteHint } from '@/components/dashboard/DashChrome'
import { buildWeeklyDigest, getRecentSessions } from '@/lib/weekly-digest'

export default async function DashboardPage() {
  const supabase = await createClient()
  const user = await getAuthUser(supabase)
  if (!user) redirect('/login')

  const stats = await getTeamStatsForUser(user.id)
  // Not a manager (or no company yet) → send them to create a team
  if (!stats) redirect('/onboarding')

  const assignment = await getAssignmentForManager(user.id)
  const pulse = await getTeamPulse(user.id, stats, assignment)
  const leagueBoard = await getLeagueBoard(user.id)
  const voiceStats = await getVoiceStats(stats.reps.map(r => r.id))
  const coachingQueue = await getCoachingQueue(user.id)
  const behavioralTrends = await getBehavioralTrendsForReps(stats.reps.map(r => r.id))

  // Only what reps chose to share, limited to this manager's own reps.
  const sharedItems = await getSharedItems(stats.companyId, stats.reps.map(r => r.id))
  const nowMs = Date.now()
  // English focus label -> the insight it came from, so the panel can show the label in Arabic.
  const focusInsights = Object.fromEntries([...behavioralTrends.values()].map(t => t.mastermindInsights[0]).filter(i => !!i).map(i => [i.experiment.label, i]))
  const digest = buildWeeklyDigest({
    shared: sharedItems.map(i => ({ repId: i.repId, practisedAt: i.practisedAt })),
    companyName: stats.companyName, reps: stats.reps, nowMs,
    sessions: await getRecentSessions(stats.reps.map(r => r.id), nowMs),
    voiceLastPracticed: Object.fromEntries([...voiceStats.byRep].map(([id, v]) => [id, v.lastPracticed])),
    focusLabels: [...behavioralTrends.values()].map(t => t.mastermindInsights[0]?.experiment.label).filter((l): l is string => !!l),
  })

  const flagCount = stats?.reps.filter(r => r.flag).length ?? 0
  const avgAccuracy = stats?.reps.length
    ? Math.round(stats.reps.reduce((s, r) => s + r.avg_accuracy, 0) / stats.reps.length)
    : 0
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://style-shift.netlify.app'

  return (
    <div style={{ position: 'relative', zIndex: 1, maxWidth: 1040, margin: '0 auto', padding: 14 }}>

      <DashHeader ihia={process.env.IHIA_ENABLED === 'true'} />

      <Kpis total={stats?.reps.length ?? 0} avgAccuracy={avgAccuracy} flagCount={flagCount} />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Panel titleKey="dash.panel.thisWeek"><WeeklyDigestPanel digest={digest} companyName={stats.companyName} focusInsights={focusInsights} /></Panel>
        <Panel titleKey="dash.panel.shared">
          <SharedByRepsPanel items={sharedItems} repNames={Object.fromEntries(stats.reps.map(r => [r.id, r.display_name]))} />
        </Panel>
        <Panel titleKey="dash.panel.pulse"><TeamPulsePanel pulse={pulse} siteUrl={siteUrl} /></Panel>
        {leagueBoard && <Panel titleKey="dash.panel.league"><LeagueBoardPanel board={leagueBoard} /></Panel>}
        <CoachingQueueAndAssign
          queue={coachingQueue} current={assignment}
          reps={stats.reps.map(r => ({ id: r.id, name: r.display_name }))}
        />
        <Panel titleKey="dash.panel.scenarios" englishOnly><ScenarioEditorPanel /></Panel>
        {scenarioBuilderEnabled() && (
          <Panel titleKey="dash.panel.sim" englishOnly>
            <SimScenarioBuilderPanel reps={stats.reps.map(r => ({ id: r.id, name: r.display_name }))} />
          </Panel>
        )}
        {keyMessageEnabled() && <Panel titleKey="dash.panel.keyMessage" englishOnly><KeyMessagePanel /></Panel>}
        {methodologyBuilderEnabled() && <Panel titleKey="dash.panel.methodology" englishOnly><MethodologyBuilderPanel /></Panel>}
        {knowledgePacksEnabled() && <Panel titleKey="dash.panel.knowledge" englishOnly><KnowledgePackPanel /></Panel>}
        <Panel titleKey="dash.panel.pin"><RepPinPanel /></Panel>
        <Panel titleKey="dash.panel.doctors" englishOnly><CompanyDoctorsPanel reps={stats.reps.map(r => ({ id: r.id, name: r.display_name }))} /></Panel>
        <Panel titleKey="dash.panel.leaderboard"><Leaderboard reps={stats?.reps ?? []} /></Panel>
        <Panel titleKey="dash.panel.heatmap"><SkillHeatmap levelAccuracy={stats?.levelAccuracy ?? []} /></Panel>
        <Panel titleKey="dash.panel.voice">
          <VoicePracticePanel stats={voiceStats} reps={stats.reps.map(r => ({ id: r.id, name: r.display_name }))} />
        </Panel>
        <Panel titleKey="dash.panel.improvement" englishOnly><ImprovementBoardPanel /></Panel>
        <Panel titleKey="dash.panel.trends">
          <BehavioralTrendsPanel reps={stats.reps.map(r => ({ id: r.id, name: r.display_name }))} trendsByRep={behavioralTrends} />
        </Panel>
        {certificationEnabled() && <Panel titleKey="dash.panel.cert" englishOnly><CertificationPanel /></Panel>}
        <Panel titleKey="dash.panel.activity"><ActivityBar activity={stats?.activity ?? []} /></Panel>
        {stats?.inviteCode && (
          <Panel titleKey="dash.panel.invite">
            <div style={{ background: 'rgba(0,0,0,.3)', border: '1px solid var(--line)', borderRadius: 10, padding: '12px 14px', fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--cyan)', wordBreak: 'break-all' }}>
              {siteUrl}/invite/{stats.inviteCode}
            </div>
            <InviteHint />
          </Panel>
        )}
      </div>
    </div>
  )
}
