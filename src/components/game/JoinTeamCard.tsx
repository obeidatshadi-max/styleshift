'use client'
import { useState } from 'react'
import { useT } from '@/lib/i18n'
import { parseInviteCode } from '@/lib/invite-code'
import { joinTeam, type JoinTeamError } from '@/lib/join-team'

/**
 * For a rep who signed up alone: paste the team link (or code) a manager shared, and this same
 * account joins that team, keeping its XP and history. Without it, a solo rep had no way in:
 * the invite link only creates a new mobile + PIN account.
 */
export default function JoinTeamCard({ onJoined }: { onJoined: () => void }) {
  const t = useT()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<JoinTeamError | 'joinTeam.err.format' | null>(null)
  const [joined, setJoined] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const code = parseInviteCode(text)
    if (!code) { setError('joinTeam.err.format'); return }
    setBusy(true); setError(null)
    const r = await joinTeam(code)
    setBusy(false)
    if (!r.ok) { setError(r.error); return }
    setJoined(r.companyName)
    setTimeout(onJoined, 1200)
  }

  return (
    <section aria-label={t('joinTeam.title')} style={{ background:'var(--panel)', border:'1px solid var(--line)', borderRadius:16, padding:16 }}>
      <h2 style={{ fontSize:18, margin:'0 0 4px' }}>{t('joinTeam.title')}</h2>
      {joined !== null ? (
        <p role="status" style={{ color:'var(--green)', fontSize:16, margin:0 }}>{t('joinTeam.done', { name: joined })}</p>
      ) : (
        <form onSubmit={submit}>
          <p style={{ color:'var(--ink-dim)', fontSize:15, lineHeight:1.5, margin:'0 0 10px' }}>{t('joinTeam.sub')}</p>
          <input aria-label={t('joinTeam.label')} dir="ltr" value={text} maxLength={300} placeholder={t('joinTeam.placeholder')}
            onChange={e => { setText(e.target.value); setError(null) }}
            style={{ width:'100%', boxSizing:'border-box', background:'rgba(0,0,0,.25)', border:'1px solid var(--line)', borderRadius:10, padding:'11px 12px', color:'var(--ink)', fontSize:16, marginBottom:10 }} />
          {error && <p role="alert" style={{ color:'var(--red)', fontSize:14, margin:'0 0 10px' }}>{t(error)}</p>}
          <button type="submit" disabled={busy || !text.trim()}
            style={{ cursor:'pointer', fontSize:15, border:'1px solid var(--cyan)', color:'var(--cyan)', background:'transparent', borderRadius:10, padding:'10px 16px', touchAction:'manipulation' }}>
            {busy ? t('joinTeam.busy') : t('joinTeam.submit')}
          </button>
        </form>
      )}
    </section>
  )
}
