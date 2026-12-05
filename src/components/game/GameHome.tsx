'use client'
import { clearCoachDrafts } from '@/lib/coach-drafts'
import { useState } from 'react'
import RankBar from './RankBar'
import GroupPanel from './GroupPanel'
import type { Section } from './AppNav'
import KpiPanel from './KpiPanel'
import type { BadgeName, RepAssignment } from '@/types/game'
import { createClient } from '@/lib/supabase-browser'
import { useRouter } from 'next/navigation'
import { useT, useBadgeLabel, useLang } from '@/lib/i18n'
import { useGameData } from '@/lib/i18n-game'
import LangToggle from '@/components/LangToggle'
import FeedbackDialectToggle from '@/components/FeedbackDialectToggle'
import StartHereCard from '@/components/game/StartHereCard'
import ThemeToggle from '@/components/ThemeToggle'
import AvatarUploader from './AvatarUploader'
import PrivacyPanel from './PrivacyPanel'
import ChampionBanner from './ChampionBanner'
import LeagueStrip from './LeagueStrip'
import NextActionCard from './NextActionCard'
import JoinTeamCard from './JoinTeamCard'
import CoachNudgeCard from './CoachNudgeCard'
import PushOptIn from './PushOptIn'
import PracticePatternLine from './PracticePatternLine'
import AssignedScenarios from './AssignedScenarios'
import MicroPractice from './MicroPractice'
import CapabilityCard from './CapabilityCard'
import MethodologyCard from './MethodologyCard'
import NextChallengeCard from './NextChallengeCard'
import PatternMemoryCard from './PatternMemoryCard'
import PracticeMyDoctor from './PracticeMyDoctor'
import KeyMessagePractice from './KeyMessagePractice'
import ProgressCard from './ProgressCard'
import MyCoachingInsights from './MyCoachingInsights'
import MyImprovementPlan from './MyImprovementPlan'
import MyCertificates from './MyCertificates'
import type { DailyLeaderboard } from '@/lib/daily-leaderboard'
import type { Standings } from '@/lib/standings'

const ALL_BADGES: BadgeName[] = ['First Scan','Crisis Tamer','Drive Whisperer','Boardroom Ace','Style Master']
const COLOR: Record<string,string> = { driver:'var(--purple)', expressive:'var(--green)', amiable:'var(--pink)', analytical:'var(--cyan)' }

interface Props {
  xp: number
  badges: BadgeName[]
  earnedLevels: number[]
  decisions: number
  correct: number
  totalReactionMs: number
  reactionCount: number
  confidence: number
  role: string
  daily: DailyLeaderboard | null
  standings: Standings | null
  assignment: RepAssignment | null
  onStartAssignment: () => void
  onAssignmentShared: () => void
  avatarUrl: string | null
  displayName: string | null
  onUploadAvatar: (file: File) => Promise<string | null>
  onStartDaily: () => void
  onShowHow: () => void
  onShowPrep: () => void
  onShowPerform: () => void
  onShowFieldCards: () => void
  /** Opens the AI Coach, optionally on a given doctor. */
  onOpenCoach: (doctorId?: string) => void
  /** Opens a doctor's Visit Prep page. */
  onOpenDoctor: (doctorId: string) => void
  onStartLevel: (n: number) => void
  /** True once the profile has loaded and the style quiz has not been taken. */
  spsPending: boolean
  onTakeSps: () => void
  /** Opens the saved selling-style result; absent until the check is done. */
  onViewSps?: () => void
  tab: Section
  /** Rep with no team: show the join-team card and the solo quiz wording. */
  solo?: boolean
  onJoinedTeam?: () => void
}

export default function GameHome({ xp, badges, earnedLevels, decisions, correct, totalReactionMs, reactionCount, confidence, role, daily, standings, assignment, onStartAssignment, onAssignmentShared, avatarUrl, displayName, onUploadAvatar, onStartDaily, onShowHow, onShowPrep, onShowPerform, onShowFieldCards, onOpenCoach, onOpenDoctor, onStartLevel, spsPending, onTakeSps, onViewSps, tab, solo = false, onJoinedTeam = () => {} }: Props) {
  const [moreOpen, setMoreOpen] = useState(false)

  const unlocked = [1, ...earnedLevels.map(n => n + 1)].filter(n => n <= 4)
  const router = useRouter()
  const t = useT()
  const { lang } = useLang()
  const badgeLabel = useBadgeLabel()
  const { STYLES, STYLE_ORDER, LEVELS, RANKS } = useGameData()

  // Localized rank title for a given XP (highest threshold not exceeding xp).
  const rankTitle = (points: number) =>
    [...RANKS].reverse().find(r => points >= r.minXp)?.name ?? RANKS[0].name

  async function signOut() {
    clearCoachDrafts()
    await createClient().auth.signOut()
    router.push('/login')
    router.refresh()
  }

  const navLinkStyle = { fontFamily: 'var(--mono)', fontSize: 14, letterSpacing: 'normal', textTransform: 'none' as const, color: 'var(--ink-dim)', textDecoration: 'none', cursor: 'pointer', background: 'none', border: 'none' }

  const panel = (title: string, children: React.ReactNode) => (
    <section style={{ background:'var(--panel)', border:'1px solid var(--line)', borderRadius:16, padding:16, boxShadow:'var(--shadow)' }}>
      <div style={{ fontFamily:'var(--mono)', fontSize:14, letterSpacing: 'normal', textTransform:'none', color:'var(--cyan)', display:'flex', alignItems:'center', gap:8, marginBottom:14 }}>
        <span style={{ width:9, height:9, borderRadius:'50%', background:'var(--cyan)', boxShadow:'var(--glow-cyan)', display:'inline-block' }} />
        {title}
      </div>
      {children}
    </section>
  )

  const dailyDone = !!daily && daily.todayLevelsDone.length >= daily.picks.length
  // A rep with no XP yet gets the first-day guide; empty score panels wait under "More".
  const isNew = xp === 0
  // Today's challenge: up top once it is done (score, streak, team), in "More" while the next-action card still offers it.
  // playButton=false when the top card already offers "play today's challenge", so it is not shown twice.
  const dailyPanelView = (playButton: boolean) => (
    daily && panel(playButton ? t('daily.title') : t('daily.leaderboard'),
      <>
        {/* Without a play button this panel sits under "More" while the top card already explains today's
            challenge and streak, so here it is only the leaderboard (review 2026-11-28 item 4). */}
        {playButton && <>
        <div style={{ color:'var(--ink-dim)', fontSize:14, lineHeight:1.5, marginBottom:12 }}>{t('daily.subtitle')}</div>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:12, flexWrap:'wrap', marginBottom:14 }}>
          <div style={{ fontFamily:'var(--mono)', fontSize:16, letterSpacing: 'normal', color:(daily.self?.streak ?? 0) > 0 ? 'var(--amber)' : 'var(--ink-dim)' }}>
            {(daily.self?.streak ?? 0) > 0 ? t('daily.streakActive', { n: daily.self!.streak }) : t('daily.streakNone')}
          </div>
          {daily.todayLevelsDone.length >= daily.picks.length ? (
            <div style={{ fontFamily:'var(--mono)', fontSize:14, letterSpacing: 'normal', color:'var(--green)' }}>{t('daily.doneToday')}</div>
          ) : playButton && (
            <div style={{ display:'flex', alignItems:'center', gap:10 }}>
              <span style={{ fontFamily:'var(--mono)', fontSize:14, letterSpacing: 'normal', color:'var(--ink-dim)' }}>
                {t('daily.todayProgress', { done: daily.todayLevelsDone.length, total: daily.picks.length })}
              </span>
              <button onClick={onStartDaily}
                style={{ display:'inline-flex', alignItems:'center', justifyContent:'center', cursor:'pointer', fontFamily:'var(--mono)', fontSize:14, letterSpacing: 'normal', textTransform:'none', border:'1px solid var(--amber)', color:'var(--on-accent)', background:'var(--amber)', borderRadius:10, padding:'11px 16px', boxShadow:'none', touchAction:'manipulation' }}>
                {daily.todayLevelsDone.length > 0 ? t('daily.continue') : t('daily.play')}
              </button>
            </div>
          )}
        </div>
        {(daily.self?.streak ?? 0) >= 2 && daily.todayLevelsDone.length < daily.picks.length && (
          <div style={{ border:'1px solid var(--red)', borderRadius:10, padding:'9px 12px', marginBottom:12, background:'rgba(255,93,108,.08)', color:'var(--red)', fontFamily:'var(--mono)', fontSize:14, letterSpacing: 'normal' }}>
            {t('daily.streakRisk', { n: daily.self!.streak })}
          </div>
        )}
        </>}
        {playButton && <div style={{ fontFamily:'var(--mono)', fontSize:14, letterSpacing: 'normal', textTransform:'none', color:'var(--ink-dim)', marginBottom:8 }}>{t('daily.leaderboard')}</div>}
        {daily.standings.length === 0 ? (
          <div style={{ color:'var(--ink-dim)', fontSize:14 }}>{t('daily.empty')}</div>
        ) : (
          <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
            {daily.standings.slice(0, 6).map((st, i) => (
              <div key={st.id} style={{ display:'flex', alignItems:'center', gap:10, padding:'8px 10px', borderRadius:10, border:'1px solid var(--line)', background: st.isSelf ? 'var(--accent-soft)' : 'var(--surface-subtle)' }}>
                <span style={{ fontFamily:'var(--mono)', fontSize:14, color:'var(--ink-dim)', width:18, textAlign:'center' }}>{i + 1}</span>
                <span style={{ flex:1, fontSize:16, color: st.isSelf ? 'var(--cyan)' : 'var(--ink)' }}>{st.isSelf ? t('daily.you') : (st.name || t('rank.unnamed'))}</span>
                {st.doneToday && <span style={{ color:'var(--green)', fontSize:14 }}>✓</span>}
                <span style={{ fontFamily:'var(--mono)', fontSize:14, color: st.streak > 0 ? 'var(--amber)' : 'var(--ink-dim)' }}>🔥 {st.streak}</span>
              </div>
            ))}
          </div>
        )}
      </>
    )
  )

  return (
    <div style={{ position:'relative', zIndex:1, maxWidth:1040, margin:'0 auto', padding:14 }}>
      <div className="home-appbar">
        <div className="wordmark"><span aria-hidden="true">↗</span>StyleShift</div>
        <div className="appearance-tools"><ThemeToggle /><LangToggle /><FeedbackDialectToggle /></div>
      </div>
      <header className="home-intro">
        <p className="visual-eyebrow">{lang === 'ar' ? 'خطوتك لمحادثة أفضل' : 'Your next good conversation'}</p>
        <h1>{lang === 'ar' ? 'تدريب بسيط. ثقة أكبر.' : 'Small practice. Big confidence.'}</h1>
        <p>{lang === 'ar' ? 'دقائق قليلة لتدخل زيارتك القادمة بثقة.' : 'A few minutes to feel ready for your next visit.'}</p>
      </header>

      <div style={{ display:'flex', flexDirection:'column', gap:14 }}>

        {tab === 'train' && <>

        {isNew && <StartHereCard spsPending={spsPending} dailyDone={dailyDone} onTakeSps={onTakeSps} onShowPrep={onShowPrep} onStartDaily={onStartDaily} />}

        {(!isNew || assignment) && <NextActionCard
          assignment={assignment} onStartAssignment={onStartAssignment} onAssignmentShared={onAssignmentShared}
          daily={daily} onStartDaily={onStartDaily}
          unlocked={unlocked} earnedLevels={earnedLevels} onStartLevel={onStartLevel}
          onShowPrep={onShowPrep}
        />}

        {dailyDone && dailyPanelView(true)}

        {spsPending && !isNew && panel(t('sps.title'),
          <>
            <div style={{ color:'var(--ink-dim)', fontSize:16, lineHeight:1.55, marginBottom:12 }}>{t(solo ? 'sps.introSolo' : 'sps.intro')}</div>
            <button onClick={onTakeSps} style={{ cursor:'pointer', fontFamily:'var(--mono)', fontSize:14, letterSpacing: 'normal', textTransform:'none', border:'1px solid var(--cyan)', color:'var(--cyan)', background:'transparent', borderRadius:10, padding:'10px 16px', touchAction:'manipulation' }}>{t('sps.start')}</button>
          </>
        )}

        {solo && <JoinTeamCard onJoined={onJoinedTeam} />}

        <CoachNudgeCard onOpenCoach={onOpenCoach} onOpenDoctor={onOpenDoctor} />
        <PushOptIn />

        <PracticePatternLine />

        <AssignedScenarios />

        <MicroPractice />

        <ProgressCard />

        {!isNew && <>
        {panel(t('home.mastery'),
          <>
            <RankBar xp={xp} />
            {onViewSps && (
              <button onClick={onViewSps} style={{ cursor:'pointer', fontFamily:'var(--mono)', fontSize:14, letterSpacing: 'normal', textTransform:'none', border:'1px solid var(--cyan)', color:'var(--cyan)', background:'transparent', borderRadius:10, padding:'9px 14px', marginBottom:14, touchAction:'manipulation' }}>
                {t('sps.viewProfile')}
              </button>
            )}
            <KpiPanel decisions={decisions} correct={correct} totalReactionMs={totalReactionMs} reactionCount={reactionCount} confidence={confidence} />
            <div style={{ marginTop:14 }}>
              {ALL_BADGES.map(name => (
                <span key={name} style={{ display:'inline-flex', alignItems:'center', gap:7, fontFamily:'var(--mono)', fontSize:14, letterSpacing: 'normal', textTransform:'none', border:`1px solid ${badges.includes(name) ? 'var(--green)' : 'var(--line)'}`, color: badges.includes(name) ? 'var(--green)' : 'var(--ink-dim)', borderRadius:20, padding:'5px 11px', background: badges.includes(name) ? 'rgba(62,224,143,.08)' : 'transparent', margin:'4px 4px 0 0' }}>
                  {badges.includes(name) ? '★' : '☆'} {badgeLabel(name)}
                </span>
              ))}
            </div>
            <AvatarUploader avatarUrl={avatarUrl} name={displayName} onUpload={onUploadAvatar} />
          </>
        )}

        {panel(t('home.ladder'),
          <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
            {LEVELS.map(l => {
              const isUnlocked = unlocked.includes(l.n)
              const isDone = earnedLevels.includes(l.n)
              return (
                <button key={l.n} disabled={!isUnlocked} onClick={() => onStartLevel(l.n)}
                  style={{ display:'flex', alignItems:'center', gap:14, textAlign:'start', width:'100%', cursor: isUnlocked ? 'pointer' : 'not-allowed', background:'linear-gradient(90deg,var(--accent-soft),var(--surface-subtle))', border:'1px solid var(--line)', borderRadius:12, padding:14, color:'var(--ink)', fontFamily:'var(--sans)', opacity: isUnlocked ? 1 : .4, touchAction:'manipulation' }}>
                  <span style={{ fontFamily:'var(--mono)', fontSize:18, fontWeight:700, width:42, height:42, flexShrink:0, display:'flex', alignItems:'center', justifyContent:'center', borderRadius:10, border:'1px solid var(--line)', background:'var(--surface-subtle)', color:'var(--cyan)' }}>{l.n}</span>
                  <span style={{ flex:1 }}>
                    <b style={{ display:'block', fontSize:16, letterSpacing: 'normal' }}>{l.title}</b>
                    <span style={{ fontSize:14, color:'var(--ink-dim)' }}>{l.sub}</span>
                  </span>
                  <span style={{ fontFamily:'var(--mono)', fontSize:14, letterSpacing: 'normal', textTransform:'none', color: isDone ? 'var(--green)' : isUnlocked ? 'var(--cyan)' : 'var(--ink-dim)', marginInlineStart:'auto' }}>
                    {isDone ? t('status.cleared') : isUnlocked ? t('status.ready') : t('status.locked')}
                  </span>
                </button>
              )
            })}
          </div>
        )}

        </>}

        <CapabilityCard />

        <MyImprovementPlan />

        <PracticeMyDoctor />

        <KeyMessagePractice />

        <button onClick={() => setMoreOpen(o => !o)} aria-expanded={moreOpen}
          style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:8, width:'100%', cursor:'pointer', fontFamily:'var(--mono)', fontSize:14, letterSpacing: 'normal', textTransform:'none', border:'1px solid var(--line)', color:'var(--ink-dim)', background:'transparent', borderRadius:10, padding:'10px 16px', touchAction:'manipulation' }}>
          {moreOpen ? t('home.less') : t('home.more')} {moreOpen ? '▲' : '▼'}
        </button>

        {moreOpen && <>

        {isNew && <>
        {panel(t('home.mastery'),
          <>
            <RankBar xp={xp} />
            {onViewSps && (
              <button onClick={onViewSps} style={{ cursor:'pointer', fontFamily:'var(--mono)', fontSize:14, letterSpacing: 'normal', textTransform:'none', border:'1px solid var(--cyan)', color:'var(--cyan)', background:'transparent', borderRadius:10, padding:'9px 14px', marginBottom:14, touchAction:'manipulation' }}>
                {t('sps.viewProfile')}
              </button>
            )}
            <KpiPanel decisions={decisions} correct={correct} totalReactionMs={totalReactionMs} reactionCount={reactionCount} confidence={confidence} />
            <div style={{ marginTop:14 }}>
              {ALL_BADGES.map(name => (
                <span key={name} style={{ display:'inline-flex', alignItems:'center', gap:7, fontFamily:'var(--mono)', fontSize:14, letterSpacing: 'normal', textTransform:'none', border:`1px solid ${badges.includes(name) ? 'var(--green)' : 'var(--line)'}`, color: badges.includes(name) ? 'var(--green)' : 'var(--ink-dim)', borderRadius:20, padding:'5px 11px', background: badges.includes(name) ? 'rgba(62,224,143,.08)' : 'transparent', margin:'4px 4px 0 0' }}>
                  {badges.includes(name) ? '★' : '☆'} {badgeLabel(name)}
                </span>
              ))}
            </div>
            <AvatarUploader avatarUrl={avatarUrl} name={displayName} onUpload={onUploadAvatar} />
          </>
        )}

        {panel(t('home.ladder'),
          <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
            {LEVELS.map(l => {
              const isUnlocked = unlocked.includes(l.n)
              const isDone = earnedLevels.includes(l.n)
              return (
                <button key={l.n} disabled={!isUnlocked} onClick={() => onStartLevel(l.n)}
                  style={{ display:'flex', alignItems:'center', gap:14, textAlign:'start', width:'100%', cursor: isUnlocked ? 'pointer' : 'not-allowed', background:'linear-gradient(90deg,var(--accent-soft),var(--surface-subtle))', border:'1px solid var(--line)', borderRadius:12, padding:14, color:'var(--ink)', fontFamily:'var(--sans)', opacity: isUnlocked ? 1 : .4, touchAction:'manipulation' }}>
                  <span style={{ fontFamily:'var(--mono)', fontSize:18, fontWeight:700, width:42, height:42, flexShrink:0, display:'flex', alignItems:'center', justifyContent:'center', borderRadius:10, border:'1px solid var(--line)', background:'var(--surface-subtle)', color:'var(--cyan)' }}>{l.n}</span>
                  <span style={{ flex:1 }}>
                    <b style={{ display:'block', fontSize:16, letterSpacing: 'normal' }}>{l.title}</b>
                    <span style={{ fontSize:14, color:'var(--ink-dim)' }}>{l.sub}</span>
                  </span>
                  <span style={{ fontFamily:'var(--mono)', fontSize:14, letterSpacing: 'normal', textTransform:'none', color: isDone ? 'var(--green)' : isUnlocked ? 'var(--cyan)' : 'var(--ink-dim)', marginInlineStart:'auto' }}>
                    {isDone ? t('status.cleared') : isUnlocked ? t('status.ready') : t('status.locked')}
                  </span>
                </button>
              )
            })}
          </div>
        )}

        </>}

        {/* The top card shows today's challenge unless an open assignment takes its place. */}
        {!dailyDone && !isNew && dailyPanelView(!!assignment && !assignment.completed)}

        <NextChallengeCard />

        <PatternMemoryCard />


        <MethodologyCard />

        <ChampionBanner
          companyName={t('eyebrow')}
          period={new Date().toLocaleDateString(lang === 'ar' ? 'ar-IQ-u-nu-latn' : 'en-GB', { month: 'long', year: 'numeric' })}
        />

        <LeagueStrip />

        <MyCoachingInsights />


        <MyCertificates />

        {standings && standings.standings.length > 1 && panel(t('rank.title'),
          <>
            <div style={{ color:'var(--ink-dim)', fontSize:14, lineHeight:1.5, marginBottom:12 }}>
              {standings.selfRank
                ? t('rank.yourPosition', { n: standings.selfRank, total: standings.teamSize })
                : t('rank.subtitle')}
            </div>
            <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
              {standings.standings.map((s, i) => {
                const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : null
                return (
                  <div key={s.id} style={{ display:'flex', alignItems:'center', gap:10, padding:'8px 10px', borderRadius:10, border:'1px solid var(--line)', background: s.isSelf ? 'var(--accent-soft)' : 'var(--surface-subtle)' }}>
                    <span style={{ fontFamily:'var(--mono)', fontSize:16, width:24, textAlign:'center' }}>{medal ?? <span style={{ color:'var(--ink-dim)' }}>{i + 1}</span>}</span>
                    <span style={{ flex:1, minWidth:0 }}>
                      <span style={{ display:'block', fontSize:16, color: s.isSelf ? 'var(--cyan)' : 'var(--ink)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                        {s.isSelf ? t('rank.you') : (s.name || t('rank.unnamed'))}
                      </span>
                      <span style={{ fontFamily:'var(--mono)', fontSize:14, letterSpacing: 'normal', color:'var(--ink-dim)', textTransform:'none' }}>{rankTitle(s.xp)}</span>
                    </span>
                    <span style={{ fontFamily:'var(--mono)', fontSize:16, color: s.isSelf ? 'var(--cyan)' : 'var(--ink-dim)' }}>{s.xp.toLocaleString()} XP</span>
                  </div>
                )
              })}
            </div>
          </>
        )}

        {panel(t('group.title'), <GroupPanel />)}


        {panel(t('home.archetypes'),
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(140px,1fr))', gap:12 }}>
            {STYLE_ORDER.map(k => {
              const s = STYLES[k]; const c = COLOR[k]
              return (
                <div key={k} style={{ border:'1px solid var(--line)', borderRadius:14, padding:14, background:'linear-gradient(180deg,rgba(255,255,255,.025),var(--surface-subtle))' }}>
                  <div style={{ width:54, height:54, borderRadius:'50%', display:'flex', alignItems:'center', justifyContent:'center', fontSize:24, marginBottom:10, border:`2px solid ${c}`, boxShadow: 'none', color:c }}>{s.icon}</div>
                  <h3 style={{ fontSize:16, letterSpacing: 'normal', marginBottom:2, color:c }}>{s.name}</h3>
                  <div style={{ fontFamily:'var(--mono)', fontSize:14, letterSpacing: 'normal', color:'var(--ink-dim)', textTransform:'none', marginBottom:8 }}>{t('style.socialStyle')}</div>
                  <p style={{ fontSize:14, color:'var(--ink-dim)', lineHeight:1.45 }}>{s.blurb}</p>
                  <div style={{ marginTop:10, fontSize:14, fontFamily:'var(--mono)', letterSpacing: 'normal' }}>
                    <b style={{ color:c, display:'block', fontSize:14, letterSpacing: 'normal', textTransform:'none', opacity:.8, marginBottom:2 }}>{t('style.coreDrive')}</b>
                    {s.drive}
                  </div>
                </div>
              )
            })}
          </div>
        )}



        {panel(t('privacy.title'), <PrivacyPanel />)}

        </>}

        </>}

        {tab === 'rehearse' && <>

        {panel(t('prep.title'),
          <>
            <div style={{ color:'var(--ink-dim)', fontSize:14, lineHeight:1.5, marginBottom:14 }}>{t('prep.subtitle')}</div>
            <button onClick={onShowPrep}
              style={{ display:'inline-flex', alignItems:'center', justifyContent:'center', gap:8, width:'100%', cursor:'pointer', fontFamily:'var(--mono)', fontSize:14, letterSpacing: 'normal', textTransform:'none', border:'1px solid var(--cyan)', color:'var(--cyan)', background:'var(--accent-soft)', borderRadius:10, padding:'12px 16px', touchAction:'manipulation' }}>
              🩺 {t('prep.reopen')}
            </button>
          </>
        )}

        </>}

        {tab === 'perform' && panel(t('perform.title'),
          <>
            <div style={{ color:'var(--ink-dim)', fontSize:14, lineHeight:1.5, marginBottom:14 }}>{t('perform.subtitle')}</div>
            <button onClick={onShowPerform}
              style={{ display:'inline-flex', alignItems:'center', justifyContent:'center', gap:8, width:'100%', cursor:'pointer', fontFamily:'var(--mono)', fontSize:14, letterSpacing: 'normal', textTransform:'none', border:'1px solid var(--cyan)', color:'var(--cyan)', background:'var(--accent-soft)', borderRadius:10, padding:'12px 16px', touchAction:'manipulation' }}>
              🤝 {t('perform.reopen')}
            </button>
          </>
        )}

      </div>

      <div className="home-utility-links">
        {role === 'manager' ? (
          <a href="/dashboard" style={navLinkStyle}>{t('nav.managerDashboard')}</a>
        ) : solo ? (
          // Only a rep without a team can start one; a team member would only be confused by it.
          <a href="/onboarding" style={navLinkStyle}>{t('nav.createTeam')}</a>
        ) : null}
        <button onClick={onShowHow} style={navLinkStyle}>{t('how.reopen')}</button>
        <button onClick={onShowFieldCards} style={navLinkStyle}>{t('nav.fieldCards')}</button>
        <button onClick={signOut} style={navLinkStyle}>{t('nav.signOut')}</button>
      </div>

      <footer style={{ textAlign:'center', color:'var(--ink-dim)', fontSize:14, letterSpacing: 'normal', padding:'18px 8px 6px', lineHeight:1.6 }}>
        {t('footer.tagline')}<br />
        {t('footer.by')} <a href="https://madarlead.com" style={{ color:'var(--cyan)', textDecoration:'none' }}>madarlead.com</a>
      </footer>
    </div>
  )
}
