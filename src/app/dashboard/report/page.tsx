import { getAuthUser } from '@/lib/auth-user'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase-server'
import { getTeamStatsForUser } from '@/lib/team-stats'
import { getVoiceStats } from '@/lib/voice-stats'
import TeamReportView from '@/components/dashboard/TeamReportView'

// Light-themed, print-optimized snapshot of the team's performance, meant to be
// saved as PDF (or printed) and shared with upper management. Separate from the
// dark interactive dashboard so it reads cleanly on paper. The text renders in
// TeamReportView, a client component that knows the chosen language.
export default async function ReportPage() {
  const supabase = await createClient()
  const user = await getAuthUser(supabase)
  if (!user) redirect('/login')

  const stats = await getTeamStatsForUser(user.id)
  if (!stats) redirect('/onboarding')
  const voiceStats = await getVoiceStats(stats.reps.map(r => r.id))

  return (
    <TeamReportView
      companyName={stats.companyName}
      reps={stats.reps.map(r => ({
        id: r.id, name: r.display_name, xp: r.xp, sessions: r.total_sessions, accuracy: r.avg_accuracy,
        voice: voiceStats.byRep.get(r.id)?.sessionsCompleted ?? 0, flag: r.flag,
      }))}
      levelAccuracy={stats.levelAccuracy}
      activity={stats.activity}
    />
  )
}
