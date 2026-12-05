'use client'
import { useLang } from '@/lib/i18n'
import { useDashT, type DashKey } from '@/lib/i18n-dashboard'

interface LevelStat { level: number; title: string; avg: number }
interface Props { levelAccuracy: LevelStat[] }

const LEVEL_COLORS = ['var(--purple)', 'var(--red)', 'var(--pink)', 'var(--cyan)']

export default function SkillHeatmap({ levelAccuracy }: Props) {
  const t = useDashT()
  const { lang } = useLang()
  const title = (l: LevelStat) => (lang === 'ar' && l.level >= 1 && l.level <= 4 ? t(`level.${l.level}` as DashKey) : l.title)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {levelAccuracy.map((l, i) => (
        <div key={l.level}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.1em', marginBottom: 5 }}>
            <span style={{ color: LEVEL_COLORS[i] }}>L{l.level} · {title(l)}</span>
            <span style={{ color: l.avg >= 90 ? 'var(--green)' : l.avg >= 70 ? 'var(--amber)' : l.avg > 0 ? 'var(--red)' : 'var(--ink-dim)' }}>
              {l.avg > 0 ? `${l.avg}%` : t('heat.noData')}
            </span>
          </div>
          <div style={{ height: 10, borderRadius: 6, background: 'var(--surface-subtle)', border: '1px solid var(--line)', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${l.avg}%`, borderRadius: 6, background: l.avg >= 90 ? 'var(--green)' : l.avg >= 70 ? 'var(--amber)' : 'var(--red)', transition: 'width .6s ease' }} />
          </div>
          {l.avg > 0 && l.avg < 70 && (
            <div style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--red)', marginTop: 3 }}>{t('heat.below')}</div>
          )}
        </div>
      ))}
    </div>
  )
}
