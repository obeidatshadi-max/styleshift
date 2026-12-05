import { createAdminClient } from '@/lib/supabase-admin'
import type { ServerTimer } from '@/lib/server-timing'
import { computeStreak, dailyPicks, isDayComplete, todayKey } from '@/lib/daily'

export interface DailyStanding {
  id: string
  name: string | null // null = rep has not set a name; the screen shows a translated fallback
  streak: number
  total: number
  doneToday: boolean
  isSelf: boolean
}

export interface DailyLeaderboard {
  picks: { level: number; scenarioId: number }[]
  today: string
  /** Levels the caller has already finished today — for resume + progress. */
  todayLevelsDone: number[]
  self: DailyStanding | null
  standings: DailyStanding[]
}

/**
 * Daily Challenge standings for the caller's team (or just themselves if they
 * have no company yet). Read with the service-role admin client, so no
 * cross-company RLS policy is needed.
 */
export async function getDailyLeaderboard(userId: string, timer?: ServerTimer): Promise<DailyLeaderboard> {
  const admin = createAdminClient()
  // Optional step timing for the Server-Timing header; plain await when no timer is passed.
  const step = <T,>(name: string, fn: () => PromiseLike<T>): PromiseLike<T> => (timer ? timer.time(name, fn) : fn())

  const { data: me } = await step('db-me', () => admin
    .from('profiles')
    .select('company_id, display_name')
    .eq('id', userId)
    .single())

  // Peers = everyone in the same company; otherwise just the caller.
  const names = new Map<string, string | null>()
  let repIds: string[] = [userId]
  if (me?.company_id) {
    const { data: peers } = await step('db-peers', () => admin
      .from('profiles')
      .select('id, display_name')
      .eq('company_id', me.company_id))
    if (peers?.length) {
      repIds = peers.map(p => p.id)
      for (const p of peers) names.set(p.id, p.display_name)
    }
  }
  if (!names.size) names.set(userId, me?.display_name ?? null)

  const since = new Date()
  since.setUTCDate(since.getUTCDate() - 90)
  const sinceKey = since.toISOString().slice(0, 10)

  const { data: rows } = await step('db-daily', () => admin
    .from('daily_challenges')
    .select('rep_id, challenge_date, level')
    .in('rep_id', repIds)
    .gte('challenge_date', sinceKey))

  // rep → date → set of levels answered that day
  const byRep = new Map<string, Map<string, Set<number>>>()
  for (const r of rows ?? []) {
    const days = byRep.get(r.rep_id) ?? new Map<string, Set<number>>()
    const levels = days.get(r.challenge_date as string) ?? new Set<number>()
    levels.add(r.level as number)
    days.set(r.challenge_date as string, levels)
    byRep.set(r.rep_id, days)
  }

  // A day only counts toward streak/total once all three levels are done.
  const completedDays = (id: string): Set<string> => {
    const out = new Set<string>()
    const days = byRep.get(id)
    if (days) for (const [date, levels] of days) if (isDayComplete(levels)) out.add(date)
    return out
  }

  const today = todayKey()
  const standings: DailyStanding[] = repIds
    .map(id => {
      const done = completedDays(id)
      return {
        id,
        name: names.get(id) ?? null,
        streak: computeStreak(done),
        total: done.size,
        doneToday: done.has(today),
        isSelf: id === userId,
      }
    })
    // Show players with history, but always include the caller.
    .filter(s => s.total > 0 || s.isSelf)
    .sort((a, b) => b.streak - a.streak || b.total - a.total)

  const self = standings.find(s => s.isSelf) ?? null
  const todayLevelsDone = [...(byRep.get(userId)?.get(today) ?? new Set<number>())]
  return { picks: dailyPicks(), today, todayLevelsDone, self, standings }
}
