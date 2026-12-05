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
import { buildWeeklyDigest, getRecentSessions } from '@/lib/weekly-digest'

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 16, padding: 16, boxShadow: 'var(--shadow)', minWidth: 0 }}>
      <div style={{ fontFamily: 'var(--mono)', fontSize: 12, letterSpacing: '.3em', textTransform: 'uppercase', color: 'var(--cyan)', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
        <span style={{ width: 9, height: 9, borderRadius: '50%', background: 'var(--cyan)', boxShadow: 'var(--glow-cyan)', display: 'inline-block' }} />
        {title}
      </div>
      {children}
    </section>
  )
}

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

      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0 18px', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div style={{ fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.45em', color: 'var(--cyan)', textTransform: 'uppercase' }}>Manager Dashboard</div>
          <h1 style={{ fontSize: 'clamp(20px,4vw,32px)', fontWeight: 800, marginTop: 4 }}>
            STYLE<span style={{ color: 'var(--cyan)' }}>SHIFT</span>
          </h1>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {process.env.IHIA_ENABLED === 'true' && <a href="/ihia" style={{ color: 'var(--cyan)', padding: '10px 16px' }}>Iraqi Healthcare Intelligence</a>}
          <a href="/dashboard/recognition" style={{ background: '#e8c060', color: '#1a1402', border: '1px solid #e8c060', borderRadius: 10, padding: '10px 16px', fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', fontWeight: 700 }}>
            🏆 Recognize #1
          </a>
          <a href="/dashboard/report" style={{ background: 'var(--cyan)', color: 'var(--on-accent)', border: '1px solid var(--cyan)', borderRadius: 10, padding: '10px 16px', fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', fontWeight: 700 }}>
            🖨 Report
          </a>
          <a href="/play" style={{ background: 'transparent', color: 'var(--cyan)', border: '1px solid var(--cyan)', borderRadius: 10, padding: '10px 16px', fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
            ← Game
          </a>
        </div>
      </header>

      {/* KPI strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 12, marginBottom: 14 }}>
        {[
          { label: 'Total Reps', val: stats?.reps.length ?? 0, color: 'var(--cyan)' },
          { label: 'Avg Accuracy', val: stats?.reps.length ? `${avgAccuracy}%` : '—', color: 'var(--green)' },
          { label: 'Need Coaching', val: flagCount, color: flagCount > 0 ? 'var(--red)' : 'var(--green)' },
        ].map(k => (
          <div key={k.label} style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 14, background: 'rgba(0,0,0,.2)', textAlign: 'center' }}>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '.18em', textTransform: 'uppercase', color: 'var(--ink-dim)' }}>{k.label}</div>
            <div style={{ fontFamily: 'var(--mono)', fontSize: 28, fontWeight: 700, margin: '6px 0 2px', color: k.color }}>{k.val}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Panel title="This Week"><WeeklyDigestPanel digest={digest} /></Panel>
        <Panel title="Shared by Reps">
          <SharedByRepsPanel items={sharedItems} repNames={Object.fromEntries(stats.reps.map(r => [r.id, r.display_name]))} />
        </Panel>
        <Panel title="Team Pulse"><TeamPulsePanel pulse={pulse} siteUrl={siteUrl} /></Panel>
        {leagueBoard && <Panel title="Team League"><LeagueBoardPanel board={leagueBoard} /></Panel>}
        <CoachingQueueAndAssign
          queue={coachingQueue} current={assignment}
          reps={stats.reps.map(r => ({ id: r.id, name: r.display_name }))}
        />
        <Panel title="Company Scenarios"><ScenarioEditorPanel /></Panel>
        {scenarioBuilderEnabled() && (
          <Panel title="Simulation Scenarios">
            <SimScenarioBuilderPanel reps={stats.reps.map(r => ({ id: r.id, name: r.display_name }))} />
          </Panel>
        )}
        {keyMessageEnabled() && <Panel title="Key Message Practice"><KeyMessagePanel /></Panel>}
        {methodologyBuilderEnabled() && <Panel title="Selling Methodology"><MethodologyBuilderPanel /></Panel>}
        {knowledgePacksEnabled() && <Panel title="Product Knowledge"><KnowledgePackPanel /></Panel>}
        <Panel title="Rep Sign-in (PIN reset)"><RepPinPanel /></Panel>
        <Panel title="AI Doctor Profiles"><CompanyDoctorsPanel reps={stats.reps.map(r => ({ id: r.id, name: r.display_name }))} /></Panel>
        <Panel title="Team Leaderboard"><Leaderboard reps={stats?.reps ?? []} /></Panel>
        <Panel title="Skill Gap Heatmap"><SkillHeatmap levelAccuracy={stats?.levelAccuracy ?? []} /></Panel>
        <Panel title="Voice Practice">
          <VoicePracticePanel stats={voiceStats} reps={stats.reps.map(r => ({ id: r.id, name: r.display_name }))} />
        </Panel>
        <Panel title="Behavioral Improvement"><ImprovementBoardPanel /></Panel>
        <Panel title="Behavioral Trends">
          <BehavioralTrendsPanel reps={stats.reps.map(r => ({ id: r.id, name: r.display_name }))} trendsByRep={behavioralTrends} />
        </Panel>
        {certificationEnabled() && <Panel title="Certification & Audit Trail"><CertificationPanel /></Panel>}
        <Panel title="Activity This Week"><ActivityBar activity={stats?.activity ?? []} /></Panel>
        {stats?.inviteCode && (
          <Panel title="Invite Link">
            <div style={{ background: 'rgba(0,0,0,.3)', border: '1px solid var(--line)', borderRadius: 10, padding: '12px 14px', fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--cyan)', wordBreak: 'break-all' }}>
              {siteUrl}/invite/{stats.inviteCode}
            </div>
            <div style={{ color: 'var(--ink-dim)', fontSize: 12, marginTop: 8 }}>Share this link with reps to join your team.</div>
          </Panel>
        )}
      </div>
    </div>
  )
}
