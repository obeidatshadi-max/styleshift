'use client'
// The printable team report. The page is a server component and cannot know the language
// (it lives in localStorage), so it loads the figures and this client view renders the text.
import { useLang } from '@/lib/i18n'
import { useDashT, type DashKey } from '@/lib/i18n-dashboard'
import PrintButton from '@/components/dashboard/PrintButton'

export interface ReportRep {
  id: string; name: string | null; xp: number; sessions: number; accuracy: number; voice: number; flag: boolean
}
interface Props {
  companyName: string
  reps: ReportRep[]
  levelAccuracy: { level: number; title: string; avg: number }[]
  activity: { day: string; count: number }[]
}

const ink = '#0f1c33'
const dim = '#5b6b85'
const line = '#dde3ec'
const accent = '#0a7ea4'

export default function TeamReportView({ companyName, reps, levelAccuracy, activity }: Props) {
  const t = useDashT()
  const { lang } = useLang()
  const ar = lang === 'ar'
  const loc = ar ? 'ar-IQ-u-nu-latn' : 'en-GB'
  const start = ar ? 'right' : 'left'
  const end = ar ? 'left' : 'right'

  const flagCount = reps.filter(r => r.flag).length
  const avgAccuracy = reps.length ? Math.round(reps.reduce((s, r) => s + r.accuracy, 0) / reps.length) : 0
  const totalSessions = reps.reduce((s, r) => s + r.sessions, 0)
  const generated = new Date().toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' })
  const levelTitle = (l: { level: number; title: string }) => (ar && l.level >= 1 && l.level <= 4 ? t(`level.${l.level}` as DashKey) : l.title)

  const th: React.CSSProperties = { textAlign: start, fontSize: 11, letterSpacing: ar ? 'normal' : '.08em', textTransform: 'uppercase', color: dim, padding: '8px 10px', borderBottom: `2px solid ${line}` }
  const thEnd: React.CSSProperties = { ...th, textAlign: end }
  const td: React.CSSProperties = { fontSize: 13, color: ink, padding: '9px 10px', borderBottom: `1px solid ${line}` }
  const tdNum: React.CSSProperties = { ...td, textAlign: end, fontVariantNumeric: 'tabular-nums' }

  return (
    <div style={{ background: '#fff', color: ink, minHeight: '100vh' }}>
      <style>{`
        @media print {
          .no-print { display: none !important; }
          @page { margin: 14mm; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      <div style={{ maxWidth: 820, margin: '0 auto', padding: 28, fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif' }}>

        {/* Toolbar (screen only) */}
        <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, gap: 10, flexWrap: 'wrap' }}>
          <a href="/dashboard" style={{ color: accent, textDecoration: 'none', fontSize: 14 }}>{t('rep.back')}</a>
          <PrintButton label={t('rep.print')} />
        </div>

        {/* Report header */}
        <header style={{ borderBottom: `3px solid ${accent}`, paddingBottom: 14, marginBottom: 22 }}>
          <div style={{ fontSize: 12, letterSpacing: ar ? 'normal' : '.3em', textTransform: 'uppercase', color: accent, fontWeight: 700 }}>{t('rep.kicker')}</div>
          <h1 style={{ fontSize: 28, fontWeight: 800, margin: '6px 0 2px' }}>{companyName}</h1>
          <div style={{ fontSize: 13, color: dim }}>{t('rep.generated', { date: generated, reps: reps.length, sessions: totalSessions })}</div>
        </header>

        {/* KPI strip */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 12, marginBottom: 26 }}>
          {([
            { key: 'dash.kpi.totalReps', val: String(reps.length) },
            { key: 'dash.kpi.avgAccuracy', val: reps.length ? `${avgAccuracy}%` : '—' },
            { key: 'dash.kpi.needCoaching', val: String(flagCount) },
          ] as const).map(k => (
            <div key={k.key} style={{ border: `1px solid ${line}`, borderRadius: 10, padding: 14, textAlign: 'center' }}>
              <div style={{ fontSize: 10, letterSpacing: ar ? 'normal' : '.14em', textTransform: 'uppercase', color: dim }}>{t(k.key)}</div>
              <div style={{ fontSize: 30, fontWeight: 800, margin: '4px 0', color: accent }}>{k.val}</div>
            </div>
          ))}
        </div>

        {/* Leaderboard */}
        <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 10px' }}>{t('rep.leaderboard')}</h2>
        {/* On a phone the wide table scrolls inside this box, not the whole page. */}
        <div style={{ overflowX: 'auto', marginBottom: 26 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={{ ...th, width: 36 }}>#</th>
              <th style={th}>{t('lb.rep')}</th>
              <th style={thEnd}>XP</th>
              <th style={thEnd}>{t('lb.sessions')}</th>
              <th style={thEnd}>{t('rep.avgAcc')}</th>
              <th style={thEnd}>{t('rep.voice')}</th>
              <th style={thEnd}>{t('lb.status')}</th>
            </tr>
          </thead>
          <tbody>
            {reps.length === 0 ? (
              <tr><td style={td} colSpan={7}>{t('rep.noReps')}</td></tr>
            ) : reps.map((r, i) => (
              <tr key={r.id}>
                <td style={{ ...td, color: dim }}>{i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}</td>
                <td style={{ ...td, fontWeight: 600 }}>{r.name || '—'}</td>
                <td style={tdNum}>{r.xp.toLocaleString(loc)}</td>
                <td style={tdNum}>{r.sessions}</td>
                <td style={tdNum}>{r.sessions ? `${r.accuracy}%` : '—'}</td>
                <td style={tdNum}>{r.voice}</td>
                <td style={{ ...td, textAlign: end, color: r.flag ? '#c0392b' : '#1e8e5a', fontWeight: 600 }}>{r.flag ? t('rep.coaching') : r.sessions ? t('rep.onTrack') : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>

        {/* Skill gaps */}
        <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 10px' }}>{t('rep.skillGap')}</h2>
        <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 26 }}>
          <thead>
            <tr><th style={th}>{t('rep.level')}</th><th style={thEnd}>{t('rep.teamAvg')}</th></tr>
          </thead>
          <tbody>
            {levelAccuracy.map(l => (
              <tr key={l.level}>
                <td style={td}>{l.level}. {levelTitle(l)}</td>
                <td style={{ ...td, textAlign: end, fontWeight: 600, color: l.avg === 0 ? dim : l.avg < 70 ? '#c0392b' : '#1e8e5a' }}>{l.avg === 0 ? '—' : `${l.avg}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Activity */}
        <h2 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 10px' }}>{t('rep.activity')}</h2>
        <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 26 }}>
          <thead>
            <tr><th style={th}>{t('rep.day')}</th><th style={thEnd}>{t('lb.sessions')}</th></tr>
          </thead>
          <tbody>
            {activity.map(a => (
              <tr key={a.day}>
                <td style={td}>{new Date(a.day).toLocaleDateString(loc, { weekday: 'short', day: 'numeric', month: 'short' })}</td>
                <td style={tdNum}>{a.count}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <footer style={{ borderTop: `1px solid ${line}`, paddingTop: 12, fontSize: 11, color: dim }}>
          {t('rep.footer')}
        </footer>
      </div>
    </div>
  )
}
