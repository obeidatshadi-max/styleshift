'use client'
import { useState } from 'react'
import type { RepStat } from '@/app/api/team-stats/route'
import { getRank } from '@/lib/game-logic'
import { SPS_PROFILES_EN } from '@/lib/sps-data'
import { SPS_PROFILES_AR } from '@/lib/sps-data-ar'
import { RANKS } from '@/lib/game-core'
import { RANKS_AR } from '@/lib/game-core-ar'
import { useLang } from '@/lib/i18n'
import { useDashT } from '@/lib/i18n-dashboard'

interface Props { reps: RepStat[] }

function AssignButton({ repName }: { repName: string }) {
  const [sent, setSent] = useState(false)
  const t = useDashT()
  function assign() {
    const link = `${window.location.origin}/play`
    navigator.clipboard.writeText(t('lb.assignMsg', { name: repName, link }))
    setSent(true)
    setTimeout(() => setSent(false), 2000)
  }
  return (
    <button onClick={assign}
      style={{ background: 'rgba(255,93,108,.12)', border: '1px solid var(--red)', color: 'var(--red)', borderRadius: 8, padding: '3px 8px', fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '.1em', textTransform: 'uppercase', cursor: 'pointer', whiteSpace: 'nowrap' }}>
      {sent ? t('lb.copied') : t('lb.assign')}
    </button>
  )
}

export default function Leaderboard({ reps }: Props) {
  const t = useDashT()
  const { lang } = useLang()
  const ar = lang === 'ar'
  const profiles = ar ? SPS_PROFILES_AR : SPS_PROFILES_EN
  const rankName = (xp: number) => {
    const rank = getRank(xp)
    return ar ? RANKS_AR[RANKS.findIndex(r => r.name === rank.name)]?.name ?? rank.name : rank.name
  }
  if (!reps.length) return (
    <div style={{ textAlign: 'center', color: 'var(--ink-dim)', fontFamily: 'var(--mono)', fontSize: 13, padding: 20 }}>
      {t('lb.empty')}
    </div>
  )

  return (
    // Six columns need ~600px. On a phone the table scrolls sideways inside the
    // panel instead of pushing the whole page wider than the screen.
    <div style={{ overflowX: 'auto', maxWidth: '100%' }}>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0, minWidth: 600 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 100px 80px 80px 90px 100px', gap: 8, padding: '8px 12px', fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: ar ? 'normal' : '.15em', textTransform: 'uppercase', color: 'var(--ink-dim)', borderBottom: '1px solid var(--line)' }}>
        <span>{t('lb.rep')}</span>
        <span style={{ textAlign: 'center' }}>{t('lb.rank')}</span>
        <span style={{ textAlign: 'center' }}>{t('lb.accuracy')}</span>
        <span style={{ textAlign: 'center' }}>{t('lb.sessions')}</span>
        <span style={{ textAlign: 'center' }}>{t('lb.style')}</span>
        <span style={{ textAlign: 'center' }}>{t('lb.status')}</span>
      </div>
      {reps.map((rep, i) => {
        const today = new Date().toISOString().slice(0, 10)
        const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10)
        const active = rep.last_visit === today || rep.last_visit === yesterday
        return (
          <div key={rep.id} style={{ display: 'grid', gridTemplateColumns: '1fr 100px 80px 80px 90px 100px', gap: 8, padding: '12px', borderBottom: '1px solid var(--line)', background: i % 2 === 0 ? 'rgba(0,0,0,.1)' : 'transparent', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{rep.display_name || rep.id.slice(0, 8)}</div>
              <div style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--ink-dim)' }}>{rep.xp} XP</div>
            </div>
            <div style={{ textAlign: 'center', fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--cyan)' }}>{rankName(rep.xp)}</div>
            <div style={{ textAlign: 'center', fontFamily: 'var(--mono)', fontSize: 14, fontWeight: 700, color: rep.avg_accuracy >= 90 ? 'var(--green)' : rep.avg_accuracy >= 70 ? 'var(--amber)' : rep.avg_accuracy > 0 ? 'var(--red)' : 'var(--ink-dim)' }}>
              {rep.avg_accuracy > 0 ? `${rep.avg_accuracy}%` : '—'}
            </div>
            <div style={{ textAlign: 'center', fontFamily: 'var(--mono)', fontSize: 13, color: 'var(--ink-dim)' }}>{rep.total_sessions}</div>
            <div style={{ textAlign: 'center' }}>
              {rep.sps_top_key
                ? <span style={{ fontSize: 10.5, fontFamily: 'var(--mono)', fontWeight: 700, color: SPS_PROFILES_EN[rep.sps_top_key].color }}>
                    {ar ? profiles[rep.sps_top_key].name : SPS_PROFILES_EN[rep.sps_top_key].name.replace('The ', '')}
                    {rep.sps_compliance_level === 'elevated' && (
                      <span title={t('lb.complianceRisk')} style={{ color: 'var(--red)', marginInlineStart: 4 }}>⚠</span>
                    )}
                  </span>
                : <span style={{ color: 'var(--ink-dim)', fontSize: 11 }}>—</span>}
            </div>
            <div style={{ textAlign: 'center' }}>
              {rep.flag ? <AssignButton repName={rep.display_name || rep.id.slice(0, 8)} /> : active ? '🔥' : '—'}
            </div>
          </div>
        )
      })}
    </div>
    </div>
  )
}
