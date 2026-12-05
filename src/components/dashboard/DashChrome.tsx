'use client'
// Dashboard page chrome (header, KPI strip, panel frame). The page itself is a server component and
// cannot know the language (it lives in localStorage), so the translated text renders here.
import LangToggle from '@/components/LangToggle'
import { useLang } from '@/lib/i18n'
import { useDashT, type DashKey } from '@/lib/i18n-dashboard'

export function Panel({ titleKey, englishOnly, children }: { titleKey: DashKey; englishOnly?: boolean; children: React.ReactNode }) {
  const t = useDashT()
  const { lang } = useLang()
  return (
    <section style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 16, padding: 16, boxShadow: 'var(--shadow)', minWidth: 0 }}>
      <div style={{ fontFamily: 'var(--mono)', fontSize: 12, letterSpacing: lang === 'ar' ? 'normal' : '.3em', textTransform: 'uppercase', color: 'var(--cyan)', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
        <span style={{ width: 9, height: 9, borderRadius: '50%', background: 'var(--cyan)', boxShadow: 'var(--glow-cyan)', display: 'inline-block' }} />
        {t(titleKey)}
      </div>
      {englishOnly && lang === 'ar' && (
        <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--ink-dim)' }}>{t('dash.englishOnly')}</p>
      )}
      {/* An English-only body keeps left-to-right layout inside the right-to-left page. */}
      {englishOnly && lang === 'ar' ? <div dir="ltr" lang="en">{children}</div> : children}
    </section>
  )
}

const navLink: React.CSSProperties = {
  borderRadius: 10, padding: '10px 16px', fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.12em',
  textTransform: 'uppercase', textDecoration: 'none', display: 'inline-flex', alignItems: 'center',
}

export function DashHeader({ ihia }: { ihia: boolean }) {
  const t = useDashT()
  const { lang } = useLang()
  return (
    <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0 18px', flexWrap: 'wrap', gap: 10 }}>
      <div>
        <div style={{ fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: lang === 'ar' ? 'normal' : '.45em', color: 'var(--cyan)', textTransform: 'uppercase' }}>{t('dash.kicker')}</div>
        <h1 style={{ fontSize: 'clamp(20px,4vw,32px)', fontWeight: 800, marginTop: 4 }} dir="ltr">
          STYLE<span style={{ color: 'var(--cyan)' }}>SHIFT</span>
        </h1>
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <LangToggle />
        {ihia && <a href="/ihia" style={{ color: 'var(--cyan)', padding: '10px 16px' }}>{t('dash.ihia')}</a>}
        <a href="/dashboard/recognition" style={{ ...navLink, background: '#e8c060', color: '#1a1402', border: '1px solid #e8c060', fontWeight: 700 }}>
          {t('dash.recognize')}
        </a>
        <a href="/dashboard/report" style={{ ...navLink, background: 'var(--cyan)', color: 'var(--on-accent)', border: '1px solid var(--cyan)', fontWeight: 700 }}>
          {t('dash.report')}
        </a>
        <a href="/play" style={{ ...navLink, background: 'transparent', color: 'var(--cyan)', border: '1px solid var(--cyan)' }}>
          {lang === 'ar' ? `${t('dash.game')} →` : `← ${t('dash.game')}`}
        </a>
      </div>
    </header>
  )
}

export function Kpis({ total, avgAccuracy, flagCount }: { total: number; avgAccuracy: number; flagCount: number }) {
  const t = useDashT()
  const { lang } = useLang()
  const items: { key: DashKey; val: string | number; color: string }[] = [
    { key: 'dash.kpi.totalReps', val: total, color: 'var(--cyan)' },
    { key: 'dash.kpi.avgAccuracy', val: total ? `${avgAccuracy}%` : '—', color: 'var(--green)' },
    { key: 'dash.kpi.needCoaching', val: flagCount, color: flagCount > 0 ? 'var(--red)' : 'var(--green)' },
  ]
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 12, marginBottom: 14 }}>
      {items.map(k => (
        <div key={k.key} style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 14, background: 'rgba(0,0,0,.2)', textAlign: 'center' }}>
          <div style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: lang === 'ar' ? 'normal' : '.18em', textTransform: 'uppercase', color: 'var(--ink-dim)' }}>{t(k.key)}</div>
          <div style={{ fontFamily: 'var(--mono)', fontSize: 28, fontWeight: 700, margin: '6px 0 2px', color: k.color }}>{k.val}</div>
        </div>
      ))}
    </div>
  )
}

export function InviteHint() {
  const t = useDashT()
  return <div style={{ color: 'var(--ink-dim)', fontSize: 12, marginTop: 8 }}>{t('dash.invite.hint')}</div>
}
