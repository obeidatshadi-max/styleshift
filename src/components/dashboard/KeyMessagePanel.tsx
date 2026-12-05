'use client'
import { useCallback, useEffect, useState } from 'react'
import { KM_MAX_MESSAGE, KM_STYLES, type Versions } from '@/lib/key-message'
import { useDashT } from '@/lib/i18n-dashboard'
import type { StyleKey } from '@/types/game'

interface Shared { repName: string | null; style: string; text: string; createdAt: string; spoken?: boolean | null }
interface Msg { id: string; text: string; mode?: string; versions: Versions | null; dueDate: string | null; total: number; completed: number; shared: Shared[] }
interface Data { role: string; messages: Msg[]; reps: Array<{ id: string; name: string | null }> }

const inputStyle: React.CSSProperties = { background: 'var(--surface-subtle)', border: '1px solid var(--line)', borderRadius: 10, padding: '10px 12px', color: 'var(--ink)', fontFamily: 'var(--sans)', fontSize: 13.5, outline: 'none', width: '100%' }
const labelStyle: React.CSSProperties = { fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '.15em', textTransform: 'uppercase', color: 'var(--ink-dim)', margin: '12px 0 6px', display: 'block' }
const primaryBtn: React.CSSProperties = { cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', border: '1px solid var(--cyan)', background: 'var(--cyan)', color: 'var(--on-accent)', borderRadius: 10, padding: '10px 14px', fontWeight: 700 }
const ghostBtn: React.CSSProperties = { cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.1em', textTransform: 'uppercase', border: '1px solid var(--line)', background: 'none', color: 'var(--ink-dim)', borderRadius: 10, padding: '8px 12px' }

/** Manager side of key-message practice. Sets a message for everyone or chosen reps, and sees who finished.
 * Hidden unless the feature is on. A rep's practice text appears here only when that rep chose to share it. */
export default function KeyMessagePanel() {
  const [data, setData] = useState<Data | null>(null)
  const [text, setText] = useState('')
  const [due, setDue] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [everyone, setEveryone] = useState(true)
  const [mode, setMode] = useState<'written' | 'verbal'>('written')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const t = useDashT()
  const styleName = (k: string) => (['driver', 'expressive', 'amiable', 'analytical'].includes(k) ? t(`style.${k as StyleKey}`) : k)

  const load = useCallback(async () => {
    const res = await fetch('/api/key-messages').catch(() => null)
    if (!res?.ok) return
    const d = await res.json() as Data
    if (d.role === 'manager') setData(d)
  }, [])
  useEffect(() => { void load() }, [load])
  if (!data) return null

  const create = async () => {
    setBusy(true); setError(null)
    const res = await fetch('/api/key-messages', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, mode, dueDate: due || null, repIds: everyone ? null : picked }),
    }).catch(() => null)
    setBusy(false)
    if (!res?.ok) { setError(res?.status === 429 ? t('km.tooMany') : t('km.failed')); return }
    setText(''); setDue(''); setPicked([]); setEveryone(true); setMode('written')
    await load()
  }
  const chip = (on: boolean): React.CSSProperties => ({ ...ghostBtn, textTransform: 'none', borderColor: on ? 'var(--cyan)' : 'var(--line)', color: on ? 'var(--cyan)' : 'var(--ink-dim)' })

  return (
    <div>
      <p style={{ color: 'var(--ink-dim)', fontSize: 13, lineHeight: 1.55, margin: '0 0 8px' }}>
        {t('km.intro')}
      </p>

      <label style={labelStyle} htmlFor="km-text">{t('km.message')}</label>
      <textarea id="km-text" rows={3} maxLength={KM_MAX_MESSAGE} value={text} onChange={e => setText(e.target.value)} style={inputStyle} />
      <div style={{ ...labelStyle, margin: '4px 0 0' }}>{t('km.left', { n: KM_MAX_MESSAGE - text.length })}</div>

      <span style={labelStyle}>{t('league.reps')}</span>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" aria-pressed={everyone} onClick={() => setEveryone(true)} style={chip(everyone)}>{t('km.everyone')}</button>
        {data.reps.map(r => {
          const on = !everyone && picked.includes(r.id)
          return <button type="button" key={r.id} aria-pressed={on} onClick={() => { setEveryone(false); setPicked(p => p.includes(r.id) ? p.filter(x => x !== r.id) : [...p, r.id]) }} style={chip(on)}>{r.name ?? t('dash.rep')}</button>
        })}
      </div>

      <span style={labelStyle}>{t('km.how')}</span>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" aria-pressed={mode === 'written'} onClick={() => setMode('written')} style={chip(mode === 'written')}>{t('km.write')}</button>
        <button type="button" aria-pressed={mode === 'verbal'} onClick={() => setMode('verbal')} style={chip(mode === 'verbal')}>{t('km.say')}</button>
      </div>

      <label style={labelStyle} htmlFor="km-due">{t('km.due')}</label>
      <input id="km-due" type="date" value={due} onChange={e => setDue(e.target.value)} style={{ ...inputStyle, width: 'auto' }} />

      <div style={{ marginTop: 14 }}>
        <button disabled={busy || !text.trim() || (!everyone && picked.length === 0)} onClick={() => void create()} style={primaryBtn}>{busy ? t('km.writing') : t('km.create')}</button>
      </div>
      {error && <p role="alert" style={{ color: 'var(--red)', fontSize: 13 }}>{error}</p>}

      <div style={{ display: 'grid', gap: 10, marginTop: 18 }}>
        {data.messages.length === 0 && <p style={{ color: 'var(--ink-dim)', fontSize: 13 }}>{t('km.none')}</p>}
        {data.messages.map(m => (
          <div key={m.id} style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 12 }}>
            <div dir="auto" style={{ fontSize: 14, lineHeight: 1.5 }}>{m.text}</div>
            <div style={{ ...labelStyle, margin: '8px 0' }}>
              {t('km.finished', { done: m.completed, total: m.total })}{m.mode === 'verbal' ? ` · ${t('km.sayShort')}` : ''}{m.dueDate ? ` · ${t('assign.due', { date: m.dueDate })}` : ''}
            </div>
            <button onClick={() => setOpenId(openId === m.id ? null : m.id)} aria-expanded={openId === m.id} style={ghostBtn}>{openId === m.id ? t('km.hide') : t('km.show')}</button>
            {openId === m.id && <div style={{ marginTop: 10, display: 'grid', gap: 8 }}>
              {m.versions && KM_STYLES.map(k => (
                <div key={k} style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 10 }}>
                  <div style={{ ...labelStyle, margin: '0 0 4px' }}>{styleName(k)}</div>
                  <div dir="auto" style={{ fontSize: 13.5, lineHeight: 1.5 }}>{m.versions![k]}</div>
                </div>
              ))}
              <div style={{ ...labelStyle, margin: '8px 0 0' }}>{t('km.shared', { n: m.shared.length })}</div>
              {m.shared.length === 0 && <div style={{ color: 'var(--ink-dim)', fontSize: 13 }}>{t('km.noShared')}</div>}
              {m.shared.map((s, i) => (
                <div key={i} style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 10 }}>
                  <div style={{ ...labelStyle, margin: '0 0 4px' }}>{s.repName ?? t('dash.rep')} · {styleName(s.style)}{s.spoken != null && <> · {t(s.spoken ? 'km.sharedSpoken' : 'km.sharedWritten')}</>}</div>
                  <div dir="auto" style={{ fontSize: 13.5, lineHeight: 1.5 }}>{s.text}</div>
                </div>
              ))}
            </div>}
          </div>
        ))}
      </div>
    </div>
  )
}
