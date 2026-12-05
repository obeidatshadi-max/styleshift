'use client'
import type { LeagueBoard } from '@/lib/leagues'
import { useDashT } from '@/lib/i18n-dashboard'

// Presentational full league table for managers, in the app language.
// Team name + avg score only — no cross-team rep detail.
export default function LeagueBoardPanel({ board }: { board: LeagueBoard }) {
  const gold = 'var(--amber)'
  const t = useDashT()
  return (
    <div>
      <div style={{ fontSize: 13, color: 'var(--ink-dim)', marginBottom: 12 }}>{board.leagueName}</div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr style={{ color: 'var(--ink-dim)', textAlign: 'start' }}>
            <th style={{ padding: '6px 8px' }}>{t('league.rank')}</th>
            <th style={{ padding: '6px 8px' }}>{t('league.team')}</th>
            <th style={{ padding: '6px 8px', textAlign: 'end' }}>{t('league.avgXp')}</th>
            <th style={{ padding: '6px 8px', textAlign: 'end' }}>{t('league.reps')}</th>
          </tr>
        </thead>
        <tbody>
          {board.teams.map(team => (
            <tr key={team.companyId}
              style={{ background: team.isSelf ? 'rgba(232,192,96,.1)' : 'transparent', borderTop: '1px solid var(--line)' }}>
              <td style={{ padding: '8px', fontWeight: 800, color: team.rank === 1 ? gold : 'var(--ink)' }}>#{team.rank}</td>
              <td style={{ padding: '8px', fontWeight: team.isSelf ? 800 : 600 }}>{team.name}{team.isSelf ? t('league.you') : ''}</td>
              <td style={{ padding: '8px', textAlign: 'end', fontWeight: 800 }}>{team.avgXp.toLocaleString('en')}</td>
              <td style={{ padding: '8px', textAlign: 'end', color: 'var(--ink-dim)' }}>{team.repCount}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
