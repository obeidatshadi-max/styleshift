/**
 * Moves the signed-in solo rep into the team that owns an invite code (POST /api/invite).
 * The route answers in English sentences, so the result is a key for the rep's own
 * dictionary, chosen by status: the screen then shows it in the rep's language.
 */
export type JoinTeamError = 'joinTeam.err.invalid' | 'joinTeam.err.full' | 'joinTeam.err.already' | 'joinTeam.err.tooMany' | 'joinTeam.err.generic'
export type JoinTeamResult = { ok: true; companyName: string } | { ok: false; error: JoinTeamError }

export async function joinTeam(code: string): Promise<JoinTeamResult> {
  const res = await fetch('/api/invite', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) }).catch(() => null)
  if (res?.ok) {
    const data = await res.json().catch(() => null) as { company?: { name?: string } } | null
    return { ok: true, companyName: data?.company?.name ?? '' }
  }
  const status = res?.status
  const error: JoinTeamError = status === 404 ? 'joinTeam.err.invalid'
    : status === 403 ? 'joinTeam.err.full'
    : status === 409 ? 'joinTeam.err.already'
    : status === 429 ? 'joinTeam.err.tooMany'
    : 'joinTeam.err.generic'
  return { ok: false, error }
}
