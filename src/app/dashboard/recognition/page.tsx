import { getAuthUser } from '@/lib/auth-user'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase-server'
import { getTeamStatsForUser } from '@/lib/team-stats'
import RecognitionView from '@/components/dashboard/RecognitionView'

// Manager-triggered recognition card for the current #1 rep (top of the XP
// leaderboard), ready to download as an image and share company-wide. The text
// renders in RecognitionView, a client component that knows the chosen language.
export default async function RecognitionPage() {
  const supabase = await createClient()
  const user = await getAuthUser(supabase)
  if (!user) redirect('/login')

  const stats = await getTeamStatsForUser(user.id)
  if (!stats) redirect('/onboarding')

  const top = stats.reps.find(r => r.xp > 0) ?? null

  return (
    <RecognitionView
      companyName={stats.companyName}
      top={top ? { name: top.display_name, avatarUrl: top.avatar_url, xp: top.xp } : null}
    />
  )
}
