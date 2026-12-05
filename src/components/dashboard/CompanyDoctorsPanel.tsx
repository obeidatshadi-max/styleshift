'use client'

import { useEffect, useState } from 'react'
import { useAudioRecorder } from '@/hooks/useAudioRecorder'
import type { DoctorInput, StyleKey } from '@/types/game'
import { useDashT } from '@/lib/i18n-dashboard'
import { useLang } from '@/lib/i18n'

interface Rep { id: string; name: string | null }
interface SharedDoctor { id: string; name: string; source_notes: string; assignedReps: { id: string; name: string }[] }
const STYLE_KEYS: StyleKey[] = ['driver', 'expressive', 'amiable', 'analytical']
const inputStyle: React.CSSProperties = { width: '100%', boxSizing: 'border-box', background: 'var(--surface-subtle)', border: '1px solid var(--line)', borderRadius: 10, padding: '10px 12px', color: 'var(--ink)', font: 'inherit' }
const labelStyle: React.CSSProperties = { display: 'grid', gap: 6, fontSize: 12.5, color: 'var(--ink-dim)' }
const primaryBtn: React.CSSProperties = { cursor: 'pointer', border: '1px solid var(--cyan)', background: 'var(--cyan)', color: 'var(--on-accent)', borderRadius: 10, padding: '11px 14px', fontWeight: 700 }
const ghostBtn: React.CSSProperties = { cursor: 'pointer', border: '1px solid var(--line)', background: 'transparent', color: 'var(--ink-dim)', borderRadius: 10, padding: '10px 12px' }

function emptyProfile(name = ''): DoctorInput {
  return {
    name, specialty: null, workplace: null, style: null, assertiveness: null, responsiveness: null,
    key_phrases: null, objections: [], objection_notes: null, notes: null,
    style_driver: null, style_expressive: null, style_amiable: null, style_analytical: null,
    hidden_concern: null, product_context: null, meeting_stage: null, available_time_min: null,
  }
}

export default function CompanyDoctorsPanel({ reps }: { reps: Rep[] }) {
  const [profiles, setProfiles] = useState<SharedDoctor[]>([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)
  const [profile, setProfile] = useState<DoctorInput>(emptyProfile())
  const [sourceNotes, setSourceNotes] = useState('')
  const [recipients, setRecipients] = useState<string[]>(reps.map(r => r.id))
  const [recording, setRecording] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const t = useDashT()
  const { lang } = useLang()
  const recorder = useAudioRecorder(null, lang)

  async function load() {
    setLoading(true)
    const res = await fetch('/api/company-doctors').catch(() => null)
    if (res?.ok) setProfiles((await res.json()).profiles ?? [])
    setLoading(false)
  }
  useEffect(() => { void load(); return () => recorder.abort() }, []) // recorder lifecycle intentionally stable

  async function toggleRecording() {
    if (recording) { await recorder.stop(); setRecording(false); return }
    const ok = await recorder.start()
    if (ok) setRecording(true)
    else setError(t('doc.noMic'))
  }

  async function transcribe() {
    const take = recorder.take()
    if (!take) return
    setBusy(true); setError('')
    // Pin the app language: auto-detect mistakes short Arabic notes for English.
    const form = new FormData(); form.append('audio', take.blob); form.append('lang', lang)
    const res = await fetch('/api/transcribe', { method: 'POST', body: form }).catch(() => null)
    setBusy(false)
    if (!res?.ok) { setError(t('doc.noTranscribe')); return }
    const data = await res.json()
    setSourceNotes(prev => `${prev}${prev ? '\n' : ''}${String(data.text ?? '')}`.slice(0, 5000))
  }

  async function submit() {
    if (!profile.name?.trim() || !profile.style || !sourceNotes.trim() || !recipients.length) {
      setError(t('doc.missing'))
      return
    }
    setBusy(true); setError('')
    const res = await fetch('/api/company-doctors', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ profile: { ...profile, notes: sourceNotes }, sourceNotes, repIds: recipients }),
    }).catch(() => null)
    setBusy(false)
    if (!res?.ok) { setError(t('doc.failed')); return }
    setProfile(emptyProfile()); setSourceNotes(''); setRecipients(reps.map(r => r.id)); setOpen(false)
    void load()
  }

  return <div style={{ display: 'grid', gap: 12 }}>
    <p style={{ color: 'var(--ink-dim)', fontSize: 12.5, lineHeight: 1.5, margin: 0 }}>
      {t('doc.intro')}
    </p>
    {loading ? <p role="status">{t('doc.loading')}</p> : profiles.map(p => (
      <div key={p.id} style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 12 }}>
        <strong>{p.name}</strong>
        <p style={{ color: 'var(--ink-dim)', fontSize: 12, margin: '6px 0 0' }}>
          {t(p.assignedReps.length === 1 ? 'doc.assignedOne' : 'doc.assigned', { n: p.assignedReps.length, names: p.assignedReps.map(r => r.name).join(t('doc.sep')) || t('doc.nobody') })}
        </p>
      </div>
    ))}
    {!open ? <button onClick={() => { setError(''); setOpen(true) }} style={{ ...primaryBtn, justifySelf: 'start' }}>{t('doc.create')}</button> : (
      <section style={{ display: 'grid', gap: 12, border: '1px solid var(--line)', borderRadius: 12, padding: 14, background: 'var(--surface-subtle)' }}>
        <label style={labelStyle}>{t('doc.name')}
          <input aria-label={t('doc.name')} maxLength={120} value={profile.name} onChange={e => setProfile(p => ({ ...p, name: e.target.value }))} style={inputStyle} />
        </label>
        <label style={labelStyle}>{t('doc.specialty')}
          <input aria-label={t('doc.specialty')} maxLength={200} value={profile.specialty ?? ''} onChange={e => setProfile(p => ({ ...p, specialty: e.target.value || null }))} style={inputStyle} />
        </label>
        <label style={labelStyle}>{t('doc.style')}
          <select aria-label={t('doc.styleShort')} value={profile.style ?? ''} onChange={e => setProfile(p => ({ ...p, style: (e.target.value || null) as StyleKey | null }))} style={inputStyle}>
            <option value="">{t('doc.chooseStyle')}</option>{STYLE_KEYS.map(s => <option key={s} value={s}>{t(`style.${s}`)}</option>)}
          </select>
        </label>
        <label style={labelStyle}>{t('doc.product')}
          <textarea aria-label={t('doc.product')} rows={3} maxLength={2000} value={profile.product_context ?? ''} onChange={e => setProfile(p => ({ ...p, product_context: e.target.value || null }))} style={inputStyle} />
        </label>
        <label style={labelStyle}>{t('doc.raise')}
          <textarea aria-label={t('doc.raise')} rows={3} maxLength={1600} value={(profile.objections ?? []).join('\n')} onChange={e => setProfile(p => ({ ...p, objections: e.target.value.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 8) }))} placeholder={t('doc.raisePh')} style={inputStyle} />
        </label>
        <label style={labelStyle}>{t('doc.notes')}
          <textarea aria-label={t('doc.notes')} rows={5} maxLength={5000} value={sourceNotes} onChange={e => setSourceNotes(e.target.value)} placeholder={t('doc.notesPh')} style={inputStyle} />
        </label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" disabled={busy} onClick={() => void toggleRecording()} style={ghostBtn}>{recording ? t('doc.stop') : t('doc.record')}</button>
          {recorder.previewUrl && <>
            <audio controls src={recorder.previewUrl} aria-label={t('doc.review')} />
            <button type="button" disabled={busy} onClick={() => void transcribe()} style={ghostBtn}>{t('doc.transcribe')}</button>
            <button type="button" disabled={busy} onClick={recorder.discard} style={ghostBtn}>{t('doc.discard')}</button>
          </>}
        </div>
        <fieldset style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 10 }}>
          <legend style={{ color: 'var(--ink-dim)', fontSize: 12 }}>{t('doc.assignTo')}</legend>
          {reps.map(rep => <label key={rep.id} style={{ display: 'flex', gap: 8, padding: '5px 0', alignItems: 'center' }}>
            <input type="checkbox" checked={recipients.includes(rep.id)} onChange={e => setRecipients(prev => e.target.checked ? [...prev, rep.id] : prev.filter(id => id !== rep.id))} />
            {rep.name || t('dash.rep')}
          </label>)}
          {!reps.length && <p>{t('pin.noReps')}</p>}
        </fieldset>
        <p style={{ color: 'var(--ink-dim)', fontSize: 11.5, lineHeight: 1.5, margin: 0 }}>{t('doc.privacy')}</p>
        {error && <p role="alert" style={{ color: 'var(--red)', margin: 0 }}>{error}</p>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" disabled={busy || recording} onClick={() => void submit()} style={primaryBtn}>{busy ? t('scn.saving') : t('doc.assign')}</button>
          <button type="button" disabled={busy} onClick={() => { setOpen(false); setError('') }} style={ghostBtn}>{t('assign.cancel')}</button>
        </div>
      </section>
    )}
  </div>
}
