'use client'
import { useEffect, useState } from 'react'
import { OBJECTION_CATEGORIES, type ObjectionCategory } from '@/lib/social-style'
import type { CompanyScenario, StyleKey } from '@/types/game'
import { useDashT } from '@/lib/i18n-dashboard'

const STYLE_KEYS: StyleKey[] = ['driver', 'expressive', 'amiable', 'analytical']


const STATUS_COLOR: Record<CompanyScenario['status'], string> = {
  draft: 'var(--ink-dim)', approved: 'var(--green)', archived: 'var(--red)',
}

interface DraftOpt { t: string; r: 'win' | 'escalate'; why: string }

function emptyOpts(): DraftOpt[] {
  return [{ t: '', r: 'win', why: '' }, { t: '', r: 'escalate', why: '' }]
}

const chip = (active: boolean, color = 'var(--cyan)'): React.CSSProperties => ({
  cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.05em',
  border: `1px solid ${active ? color : 'var(--line)'}`, borderRadius: 18,
  padding: '6px 12px', color: active ? color : 'var(--ink-dim)',
  background: active ? `${color}1a` : 'transparent', touchAction: 'manipulation',
})
const inputStyle: React.CSSProperties = {
  background: 'var(--surface-subtle)', border: '1px solid var(--line)', borderRadius: 10,
  padding: '10px 12px', color: 'var(--ink)', fontFamily: 'var(--sans)', fontSize: 13.5, outline: 'none', width: '100%',
}
const labelStyle: React.CSSProperties = { fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '.15em', textTransform: 'uppercase', color: 'var(--ink-dim)', marginBottom: 6, display: 'block' }
const primaryBtn: React.CSSProperties = { cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', border: '1px solid var(--cyan)', background: 'var(--cyan)', color: 'var(--on-accent)', borderRadius: 10, padding: '11px 14px', fontWeight: 700 }
const ghostBtn: React.CSSProperties = { cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', border: '1px solid var(--line)', background: 'none', color: 'var(--ink-dim)', borderRadius: 10, padding: '11px 14px' }

/**
 * Manager-only: author a company scenario as a draft, then approve it
 * (compliance sign-off) so reps can see it, or archive it to pull it without
 * deleting the record. Reps only ever see 'approved' rows (enforced server-side).
 */
export default function ScenarioEditorPanel() {
  const [scenarios, setScenarios] = useState<CompanyScenario[] | null>(null)
  const [open, setOpen] = useState(false)
  const [style, setStyle] = useState<StyleKey>('driver')
  const [category, setCategory] = useState<ObjectionCategory>('evidence')
  const [name, setName] = useState('')
  const [crisis, setCrisis] = useState('')
  const [q, setQ] = useState('')
  const [opts, setOpts] = useState<DraftOpt[]>(emptyOpts())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const t = useDashT()
  const styleLabel = (k: StyleKey) => t(`style.${k}`)
  const catLabel = (k: ObjectionCategory) => t(`assign.cat.${k}`)

  async function load() {
    const res = await fetch('/api/scenarios').catch(() => null)
    if (res?.ok) setScenarios(await res.json())
  }
  useEffect(() => { void load() }, [])

  function resetForm() {
    setStyle('driver'); setCategory('evidence'); setName(''); setCrisis(''); setQ(''); setOpts(emptyOpts()); setError(null)
  }

  function updateOpt(i: number, patch: Partial<DraftOpt>) {
    setOpts(prev => prev.map((o, oi) => oi === i ? { ...o, ...patch } : o))
  }

  async function submit() {
    setSaving(true); setError(null)
    const res = await fetch('/api/scenarios', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ style, category, name, crisis, q, opts }),
    }).catch(() => null)
    setSaving(false)
    if (!res?.ok) { setError(t('scn.error')); return }
    resetForm(); setOpen(false)
    void load()
  }

  async function setStatus(id: string, status: CompanyScenario['status']) {
    setBusyId(id)
    await fetch(`/api/scenarios/${id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }),
    }).catch(() => null)
    setBusyId(null)
    void load()
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ color: 'var(--ink-dim)', fontSize: 12.5, lineHeight: 1.5 }}>
        {t('scn.intro')}
      </div>

      {scenarios === null ? (
        <div style={{ color: 'var(--ink-dim)', fontSize: 13 }}>…</div>
      ) : scenarios.length === 0 ? (
        <div style={{ color: 'var(--ink-dim)', fontSize: 12.5 }}>{t('scn.none')}</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {scenarios.map(s => (
            <div key={s.id} style={{ border: '1px solid var(--line)', borderRadius: 10, padding: '10px 12px', background: 'var(--surface-subtle)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div>
                  <span style={{ fontSize: 13.5, fontWeight: 700 }}>{s.name}</span>
                  <span style={{ fontFamily: 'var(--mono)', fontSize: 10.5, color: 'var(--ink-dim)', marginInlineStart: 8 }}>{styleLabel(s.style)} · {catLabel(s.category)}</span>
                </div>
                <span style={{ fontFamily: 'var(--mono)', fontSize: 10.5, letterSpacing: '.1em', textTransform: 'uppercase', color: STATUS_COLOR[s.status] }}>{t(`scn.status.${s.status}`)}</span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-dim)', marginTop: 6, lineHeight: 1.4 }}>{s.crisis}</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                {s.status !== 'approved' && (
                  <button disabled={busyId === s.id} onClick={() => setStatus(s.id, 'approved')} style={{ ...ghostBtn, fontSize: 10.5, padding: '6px 10px', border: '1px solid var(--green)', color: 'var(--green)' }}>
                    {t('scn.approve')}
                  </button>
                )}
                {s.status !== 'archived' && (
                  <button disabled={busyId === s.id} onClick={() => setStatus(s.id, 'archived')} style={{ ...ghostBtn, fontSize: 10.5, padding: '6px 10px' }}>
                    {t('scn.archive')}
                  </button>
                )}
                {s.status === 'archived' && (
                  <button disabled={busyId === s.id} onClick={() => setStatus(s.id, 'draft')} style={{ ...ghostBtn, fontSize: 10.5, padding: '6px 10px' }}>
                    {t('scn.backToDraft')}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {open ? (
        <div style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 14, background: 'var(--surface-subtle)', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <span style={labelStyle}>{t('scn.styleLabel')}</span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {STYLE_KEYS.map(k => (
                <button key={k} style={chip(style === k)} onClick={() => setStyle(k)}>{styleLabel(k)}</button>
              ))}
            </div>
          </div>
          <div>
            <span style={labelStyle}>{t('scn.catLabel')}</span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {OBJECTION_CATEGORIES.map(k => (
                <button key={k} style={chip(category === k, 'var(--purple)')} onClick={() => setCategory(k)}>{catLabel(k)}</button>
              ))}
            </div>
          </div>
          <div><span style={labelStyle}>{t('scn.name')}</span>
            <input value={name} onChange={e => setName(e.target.value)} placeholder={t('scn.namePh')} style={inputStyle} />
          </div>
          <div><span style={labelStyle}>{t('scn.crisis')}</span>
            <textarea value={crisis} onChange={e => setCrisis(e.target.value)} rows={2} style={{ ...inputStyle, resize: 'vertical' as const }} />
          </div>
          <div><span style={labelStyle}>{t('scn.prompt')}</span>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('scn.promptPh')} style={inputStyle} />
          </div>
          <div>
            <span style={labelStyle}>{t('scn.options')}</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {opts.map((o, i) => (
                <div key={i} style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button style={{ ...chip(o.r === 'win', 'var(--green)'), flex: 1 }} onClick={() => updateOpt(i, { r: 'win' })}>{t('scn.win')}</button>
                    <button style={{ ...chip(o.r === 'escalate', 'var(--red)'), flex: 1 }} onClick={() => updateOpt(i, { r: 'escalate' })}>{t('scn.escalate')}</button>
                    {opts.length > 2 && (
                      <button style={ghostBtn} onClick={() => setOpts(prev => prev.filter((_, oi) => oi !== i))}>✕</button>
                    )}
                  </div>
                  <input value={o.t} onChange={e => updateOpt(i, { t: e.target.value })} placeholder={t('scn.repSays')} style={inputStyle} />
                  <input value={o.why} onChange={e => updateOpt(i, { why: e.target.value })} placeholder={t('scn.why')} style={inputStyle} />
                </div>
              ))}
              {opts.length < 4 && (
                <button style={ghostBtn} onClick={() => setOpts(prev => [...prev, { t: '', r: 'escalate', why: '' }])}>{t('scn.addOption')}</button>
              )}
            </div>
          </div>
          {error && <div style={{ color: 'var(--red)', fontSize: 12 }}>{error}</div>}
          <div style={{ display: 'flex', gap: 10 }}>
            <button onClick={submit} disabled={saving} style={{ ...primaryBtn, flex: 1, opacity: saving ? .6 : 1 }}>{saving ? t('scn.saving') : t('scn.save')}</button>
            <button onClick={() => { setOpen(false); resetForm() }} style={ghostBtn}>{t('assign.cancel')}</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setOpen(true)} style={{ cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', border: '1px solid var(--cyan)', color: 'var(--cyan)', background: 'var(--accent-soft)', borderRadius: 10, padding: '12px 16px', touchAction: 'manipulation' }}>
          {t('scn.new')}
        </button>
      )}
    </div>
  )
}
