import type { createAdminClient } from '@/lib/supabase-admin'
import { isClearStep, isObjectionType, isPhysicianState, type ClearStep, type ObjectionType, type PhysicianState } from '@/lib/voice-partner-core'
import { XP_VALUES } from '@/lib/game-core'
import { awardXp } from '@/lib/xp-server'

// AI-Doctor results are written by the server, never by the browser (validation audit
// 2026-11-12, W5). The judge routes call these with the service-role client after they
// have checked who the rep is and that the doctor is theirs, so every write here sets
// rep_id from the authenticated user. Migration 20261112120000 removes reps' own insert
// rights on conversation_turns and voice_partner_sessions.
//
// Turn-based practice (2026-12-05): once the server has stored a session's rows, the judge
// reads the conversation, the doctor's state and the CLEAR steps from those rows, not from
// what the browser resends. Still not proven: the live call's transcript, which is assembled
// in the browser. What is proven: the outcome, turn count and CLEAR steps stored for a session
// are the server judge's, and a lost session is stored whether or not the browser reports it.

type Admin = ReturnType<typeof createAdminClient>

export interface SessionState {
  /** The server opened this session for this rep (it stored at least one turn row). */
  started: boolean
  /** Doctor of the session's first stored row, or null when not started. */
  doctorId: string | null
  /** Turn rows the server stored: the next turn's index. */
  rowCount: number
  /** Rep turns the server stored. */
  count: number
  clearSteps: ClearStep[]
  /** The judge already resolved this session (its result row exists). */
  resolved: boolean
  /** The conversation as the server stored it, oldest first. */
  history: { role: 'doctor' | 'rep'; text: string }[]
  /** The doctor's state after the last stored row, or null when none is stored. */
  state: PhysicianState | null
  /** Objection type of the session's first stored row. */
  objectionType: ObjectionType | null
}

/** What the server itself stored for this session so far. Everything here comes from rows
 * written with the service role, never from what the browser resends. */
export async function sessionState(admin: Admin, sessionId: string, repId: string): Promise<SessionState> {
  const [turns, result] = await Promise.all([
    admin.from('conversation_turns').select('turn_index, role, text, clear_steps_hit, doctor_id, objection_type, trust, skepticism, engagement, time_pressure')
      .eq('session_id', sessionId).eq('rep_id', repId),
    // Scoped to the rep: another rep's row with the same id must never mark this session resolved.
    admin.from('voice_partner_sessions').select('id').eq('id', sessionId).eq('rep_id', repId).maybeSingle(),
  ])
  const rows = ((turns.data ?? []) as StoredTurn[]).sort((a, b) => a.turn_index - b.turn_index)
  const rep = rows.filter(r => r.role === 'rep')
  const steps = rep.flatMap(r => (Array.isArray(r.clear_steps_hit) ? r.clear_steps_hit.filter(isClearStep) : []))
  const history = rows
    .filter(r => (r.role === 'doctor' || r.role === 'rep') && typeof r.text === 'string' && r.text.trim())
    .map(r => ({ role: r.role as 'doctor' | 'rep', text: r.text as string }))
  const last = rows[rows.length - 1]
  const lastState = last && { trust: last.trust, skepticism: last.skepticism, engagement: last.engagement, timePressure: last.time_pressure }
  const objection = rows[0]?.objection_type
  return {
    started: rows.length > 0, doctorId: rows[0]?.doctor_id ?? null, rowCount: rows.length,
    count: rep.length, clearSteps: [...new Set(steps)], resolved: !!result.data,
    history, state: isPhysicianState(lastState) ? lastState : null,
    objectionType: isObjectionType(objection) ? objection : null,
  }
}

interface StoredTurn {
  turn_index: number; role: string; text: unknown; clear_steps_hit: unknown; doctor_id: string | null
  objection_type: unknown; trust: unknown; skepticism: unknown; engagement: unknown; time_pressure: unknown
}

export interface ResolvedSession {
  id: string
  repId: string
  doctorId: string
  style: string | null
  objectionType: ObjectionType
  outcome: 'won' | 'escalated'
  clearSteps: ClearStep[]
  turnCount: number
  difficulty: string | null
}

/** Stores the judge's result once. A second resolution of the same session never
 * overwrites the first, so a lost session cannot be re-rolled into a win. */
export async function recordResolvedSession(admin: Admin, s: ResolvedSession): Promise<'saved' | 'exists' | 'failed'> {
  const { error } = await admin.from('voice_partner_sessions').insert({
    id: s.id, rep_id: s.repId, doctor_id: s.doctorId, style: s.style, objection_type: s.objectionType,
    outcome: s.outcome, clear_steps_hit: [...new Set(s.clearSteps)], turn_count: s.turnCount,
    ...(s.difficulty ? { difficulty: s.difficulty } : {}),
  })
  if (!error) {
    // A win earns XP once: only the first resolution of a session is ever saved.
    if (s.outcome === 'won') {
      try { await awardXp(admin, s.repId, XP_VALUES.voicePartnerWin, 'voice_win') }
      catch (e) { console.warn('voice win XP failed:', e instanceof Error ? e.message : e) }
    }
    return 'saved'
  }
  if ((error as { code?: string }).code === '23505') {
    // 'exists' only when the existing row is this rep's. A row with the same id owned by someone
    // else means this result was not stored, so say so instead of silently dropping it.
    const { data } = await admin.from('voice_partner_sessions').select('rep_id').eq('id', s.id).maybeSingle()
    if ((data as { rep_id?: string } | null)?.rep_id === s.repId) return 'exists'
    console.warn('voice_partner_sessions: session id already used by another rep; result not stored')
    return 'failed'
  }
  console.warn('voice_partner_sessions insert failed:', error.message)
  return 'failed'
}
