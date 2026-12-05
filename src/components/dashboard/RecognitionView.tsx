'use client'
// The recognition page body. The page is a server component and cannot know the language
// (it lives in localStorage), so it loads the top rep and this client view renders the text.
import { RANKS } from '@/lib/game-core'
import { RANKS_AR } from '@/lib/game-core-ar'
import { useLang } from '@/lib/i18n'
import { useDashT } from '@/lib/i18n-dashboard'
import RecognitionCard from '@/components/dashboard/RecognitionCard'

interface Props {
  top: { name: string | null; avatarUrl: string | null; xp: number } | null
  companyName: string
}

export default function RecognitionView({ top, companyName }: Props) {
  const t = useDashT()
  const { lang } = useLang()
  const ar = lang === 'ar'
  const ranks = ar ? RANKS_AR : RANKS
  const rankTitle = (xp: number) => [...ranks].reverse().find(r => xp >= r.minXp)?.name ?? ranks[0].name
  const period = new Date().toLocaleDateString(ar ? 'ar-IQ-u-nu-latn' : 'en-GB', { month: 'long', year: 'numeric' })

  return (
    <div style={{ minHeight: '100vh', padding: 24 }}>
      <style>{`@media print { .no-print { display: none !important; } }`}</style>
      <div style={{ maxWidth: 560, margin: '0 auto' }}>
        <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22, gap: 10, flexWrap: 'wrap' }}>
          <a href="/dashboard" style={{ color: 'var(--cyan)', textDecoration: 'none', fontSize: 14 }}>{t('rep.back')}</a>
          <a href="/dashboard/report" style={{ color: 'var(--ink-dim)', textDecoration: 'none', fontSize: 13 }}>{t('recog.report')}</a>
        </div>

        {top ? (
          // The card is a fixed 460px so the downloaded PNG always looks the same;
          // on a narrow phone it scrolls inside this box instead of widening the page.
          <div style={{ overflowX: 'auto' }}>
          <RecognitionCard
            name={top.name || t('recog.topPerformer')}
            avatarUrl={top.avatarUrl}
            xp={top.xp}
            rankTitle={rankTitle(top.xp)}
            companyName={companyName}
            period={period}
            labels={ar ? {
              champion: t('recog.champion'), first: t('recog.first'), totalXp: t('recog.totalXp'), rank: t('lb.rank'),
              tagline: t('recog.tagline'), preparing: t('recog.preparing'), download: t('recog.download'),
            } : undefined}
          />
          </div>
        ) : (
          <div style={{ textAlign: 'center', color: 'var(--ink-dim)', padding: '60px 20px', border: '1px solid var(--line)', borderRadius: 16 }}>
            {t('recog.none')}
          </div>
        )}

        {top && !top.avatarUrl && (
          <p className="no-print" style={{ textAlign: 'center', color: 'var(--ink-dim)', fontSize: 12.5, marginTop: 16, lineHeight: 1.5 }}>
            {t('recog.noPhoto', { name: top.name || t('recog.thisRep') })}
          </p>
        )}
      </div>
    </div>
  )
}
