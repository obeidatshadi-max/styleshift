'use client'
import { useCallback, useEffect, useState } from 'react'
import TextSimulation from '@/components/game/TextSimulation'
import { SPECIALTIES, SPECIALTY_ORDER } from '@/lib/game-core'
import { SPECIALTIES_AR } from '@/lib/game-core-ar'
import { useLang, useT } from '@/lib/i18n'
import { useDashT, type DashKey } from '@/lib/i18n-dashboard'
import { localizeServerErrors } from '@/lib/server-errors-ar'
import { previewScenario, doctorFromScenario } from '@/lib/scenario-persona'
import { OBJECTION_TYPES, type ObjectionType } from '@/lib/voice-partner-core'
import { COMPETENCIES, type Competency } from '@/schemas/observation'
import {
  ADOPTION_ATTITUDES, RELATIONSHIP_STAGES, SENIORITIES, SIM_DIFFICULTIES,
  toEngineSetup, type SimScenario, type SimScenarioRecord,
} from '@/schemas/scenario'
import { defaultScoringConfig } from '@/scoring/config'

const BEHAVIORS = Object.values(defaultScoringConfig.competencies).flatMap(c => Object.keys(c.behaviors))
const STYLES = ['driver', 'expressive', 'amiable', 'analytical'] as const
const STATUS_COLOR = { draft: 'var(--ink-dim)', approved: 'var(--green)', archived: 'var(--red)' } as const
const label = (v: string) => v.replace(/_/g, ' ')

const chip = (active: boolean): React.CSSProperties => ({
  cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.05em',
  border: `1px solid ${active ? 'var(--cyan)' : 'var(--line)'}`, borderRadius: 18, padding: '6px 12px',
  color: active ? 'var(--cyan)' : 'var(--ink-dim)', background: active ? 'rgba(0,229,255,.1)' : 'transparent', touchAction: 'manipulation',
})
const inputStyle: React.CSSProperties = { background: 'var(--surface-subtle)', border: '1px solid var(--line)', borderRadius: 10, padding: '10px 12px', color: 'var(--ink)', fontFamily: 'var(--sans)', fontSize: 13.5, outline: 'none', width: '100%' }
const labelStyle: React.CSSProperties = { fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '.15em', textTransform: 'uppercase', color: 'var(--ink-dim)', margin: '12px 0 6px', display: 'block' }
const primaryBtn: React.CSSProperties = { cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', border: '1px solid var(--cyan)', background: 'var(--cyan)', color: 'var(--on-accent)', borderRadius: 10, padding: '10px 14px', fontWeight: 700 }
const ghostBtn: React.CSSProperties = { cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '.1em', textTransform: 'uppercase', border: '1px solid var(--line)', background: 'none', color: 'var(--ink-dim)', borderRadius: 10, padding: '8px 12px' }

interface Form {
  name: string; description: string; therapeuticArea: string; productName: string
  specialty: string; seniority: string; style: string; relationshipStage: string; adoptionAttitude: string
  mainConcerns: string; hiddenConcern: string; competitorSituation: string; patientPopulation: string
  visitPurpose: string; learningObjectives: string; expectedCompetencies: Competency[]
  difficulty: string; language: string; availableTimeMin: string; desiredNextStep: string
  required: ObjectionType[]; optional: ObjectionType[]; focus: string[]; coachInstructions: string; knowledgePackId: string
}

const EMPTY: Form = {
  name: '', description: '', therapeuticArea: '', productName: '',
  specialty: 'cardiology', seniority: 'specialist', style: 'analytical', relationshipStage: 'new', adoptionAttitude: 'neutral',
  mainConcerns: '', hiddenConcern: '', competitorSituation: '', patientPopulation: '',
  visitPurpose: '', learningObjectives: '', expectedCompetencies: ['discovery'],
  difficulty: 'normal', language: 'en', availableTimeMin: '5', desiredNextStep: '',
  required: [], optional: [], focus: [], coachInstructions: '', knowledgePackId: '',
}

const lines = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean)

function toPayload(f: Form) {
  const orNull = (s: string) => (s.trim() ? s.trim() : null)
  return {
    name: f.name, description: f.description, therapeuticArea: f.therapeuticArea, knowledgePackId: orNull(f.knowledgePackId), productName: orNull(f.productName),
    physician: { specialty: f.specialty, seniority: f.seniority, style: f.style, relationshipStage: f.relationshipStage, adoptionAttitude: f.adoptionAttitude },
    mainConcerns: lines(f.mainConcerns), hiddenConcern: orNull(f.hiddenConcern), competitorSituation: orNull(f.competitorSituation),
    patientPopulation: orNull(f.patientPopulation), visitPurpose: f.visitPurpose, learningObjectives: lines(f.learningObjectives),
    expectedCompetencies: f.expectedCompetencies, difficulty: f.difficulty, language: f.language,
    // Only the Iraqi doctor voice exists today.
    arabicVariant: f.language === 'ar' ? 'iraqi' : undefined,
    availableTimeMin: Number(f.availableTimeMin), desiredNextStep: orNull(f.desiredNextStep),
    requiredObjections: f.required.map(type => ({ type, text: null })),
    optionalObjections: f.optional.map(type => ({ type, text: null })),
    scoringCriteria: f.focus.map(behavior => ({ behavior, emphasis: 'focus' })),
    coachInstructions: orNull(f.coachInstructions),
  }
}

function toForm(s: SimScenario): Form {
  return {
    name: s.name, description: s.description, therapeuticArea: s.therapeuticArea, productName: s.productName ?? '',
    specialty: s.physician.specialty, seniority: s.physician.seniority, style: s.physician.style,
    relationshipStage: s.physician.relationshipStage, adoptionAttitude: s.physician.adoptionAttitude,
    mainConcerns: s.mainConcerns.join('\n'), hiddenConcern: s.hiddenConcern ?? '', competitorSituation: s.competitorSituation ?? '',
    patientPopulation: s.patientPopulation ?? '', visitPurpose: s.visitPurpose, learningObjectives: s.learningObjectives.join('\n'),
    expectedCompetencies: s.expectedCompetencies, difficulty: s.difficulty, language: s.language,
    availableTimeMin: String(s.availableTimeMin), desiredNextStep: s.desiredNextStep ?? '',
    required: s.requiredObjections.map(o => o.type), optional: s.optionalObjections.map(o => o.type),
    focus: s.scoringCriteria.filter(c => c.emphasis === 'focus').map(c => c.behavior), coachInstructions: s.coachInstructions ?? '', knowledgePackId: s.knowledgePackId ?? '',
  }
}

const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v])

function Select({ value, options, onChange }: { value: string; options: ReadonlyArray<{ v: string; l: string }>; onChange: (v: string) => void }) {
  return <select value={value} onChange={e => onChange(e.target.value)} style={inputStyle}>{options.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}</select>
}

interface Assignment { id: string; assigneeRepId: string | null }

/**
 * Manager-only builder for AI-Doctor simulation scenarios. All logic lives in
 * the schema, API and persona mapper - this component only edits a form and
 * calls the API. Basic fields are always shown; everything optional sits under
 * "More options".
 */
export default function SimScenarioBuilderPanel({ reps }: { reps: Array<{ id: string; name: string | null }> }) {
  const [list, setList] = useState<SimScenarioRecord[] | null>(null)
  const [disabled, setDisabled] = useState(false)
  const [form, setForm] = useState<Form | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [more, setMore] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [testing, setTesting] = useState<SimScenarioRecord | null>(null)
  const [assigning, setAssigning] = useState<string | null>(null)
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [packs, setPacks] = useState<Array<{ id: string; name: string; productName: string }>>([])
  const formOpen = form !== null
  useEffect(() => {
    if (!formOpen) return
    fetch('/api/knowledge-packs')
      .then(r => (r.ok ? r.json() : []))
      .then((l: Array<{ id: string; name: string; productName: string; status: string }>) => setPacks(l.filter(p => p.status === 'approved')))
      .catch(() => setPacks([]))
  }, [formOpen])
  const [assignee, setAssignee] = useState('')
  const t = useDashT()
  const tMain = useT()
  const { lang } = useLang()
  const ar = lang === 'ar'
  const lbl = (group: string, v: string) => (ar ? t(`sim.${group}.${v}` as DashKey) : label(v))
  const optsFor = (group: string, list: readonly string[]) => list.map(v => ({ v, l: lbl(group, v) }))
  const specialtyName = (s: string) => ((ar ? SPECIALTIES_AR : SPECIALTIES) as Record<string, { name: string }>)[s]?.name ?? s
  const styleName = (s: string) => (ar ? t(`style.${s}` as DashKey) : s)
  const objName = (o: ObjectionType) => (ar ? t(`obj.${o}`) : label(o))
  const behName = (b: string) => (ar ? tMain(`sim.beh.${b}`) : label(b))
  // The English preview comes from scenario-persona; the Arabic one is rebuilt here from the same fields.
  const previewFor = (s: SimScenarioRecord) => {
    const p = previewScenario(s)
    if (!ar) return p
    const setup = toEngineSetup(s)
    const warnings = [
      !s.hiddenConcern && t('sim.pv.w.hidden'), !s.requiredObjections.length && t('sim.pv.w.required'),
      s.language === 'ar' && t('sim.pv.w.ar'), s.knowledgePackId && t('sim.pv.w.pack'), setup.skepticismBias > 0 && t('sim.pv.w.skeptical'),
    ].filter((w): w is string => !!w)
    return {
      headline: `${t('sim.pv.doctor', { seniority: lbl('sen', s.physician.seniority), specialty: specialtyName(s.physician.specialty) })} · ${styleName(s.physician.style)} · ${lbl('diff', s.difficulty)} · ${t('sim.min', { n: s.availableTimeMin })}`,
      doctorBrief: [
        t('sim.pv.concerns', { v: s.mainConcerns.join('؛ ') }),
        s.hiddenConcern ? t('sim.pv.hidden', { v: s.hiddenConcern }) : '',
        t('sim.pv.purpose', { v: s.visitPurpose }),
        s.desiredNextStep ? t('sim.pv.next', { v: s.desiredNextStep }) : '',
        s.requiredObjections.length ? t('sim.pv.required', { v: s.requiredObjections.map(o => o.text ?? objName(o.type)).join('؛ ') }) : '',
      ].filter(Boolean),
      engine: [t('sim.pv.engine', { v: lbl('eng', setup.difficulty) }), t('sim.pv.lang', { v: s.language === 'ar' ? t('sim.arabicIraqi') : t('sim.english') })],
      warnings,
    }
  }

  const load = useCallback(async () => {
    const res = await fetch('/api/sim-scenarios').catch(() => null)
    if (!res || res.status === 404) { setDisabled(true); return }
    if (res.ok) setList(await res.json())
  }, [])
  useEffect(() => { void load() }, [load])

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm(f => (f ? { ...f, [k]: v } : f))

  async function call(url: string, method: string, body?: unknown): Promise<boolean> {
    setBusy(true); setErrors([])
    const res = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).catch(() => null)
    setBusy(false)
    if (!res) { setErrors([t('kp.netErr')]); return false }
    if (!res.ok) { const d = await res.json().catch(() => null); setErrors(localizeServerErrors(d?.errors ?? [t('kp.reqErr')], lang)); return false }
    return true
  }

  async function save() {
    if (!form) return
    const ok = await call(editingId ? `/api/sim-scenarios/${editingId}` : '/api/sim-scenarios', editingId ? 'PUT' : 'POST', toPayload(form))
    if (ok) { setForm(null); setEditingId(null); await load() }
  }
  async function status(id: string, st: string) { if (await call(`/api/sim-scenarios/${id}`, 'PATCH', { status: st })) await load() }
  async function duplicate(id: string) { if (await call(`/api/sim-scenarios/${id}/duplicate`, 'POST')) await load() }
  async function openAssign(id: string) {
    setAssigning(id); setAssignee('')
    const res = await fetch(`/api/sim-scenarios/${id}/assign`).catch(() => null)
    setAssignments(res?.ok ? await res.json() : [])
  }
  async function addAssignment(id: string) {
    if (await call(`/api/sim-scenarios/${id}/assign`, 'POST', { repId: assignee === '' ? null : assignee })) await openAssign(id)
  }
  async function removeAssignment(id: string, assignmentId: string) {
    if (await call(`/api/sim-scenarios/${id}/assign`, 'DELETE', { assignmentId })) await openAssign(id)
  }

  if (disabled) return <div style={{ color: 'var(--ink-dim)', fontSize: 13 }}>{t('sim.disabled')}</div>
  if (testing) {
    return (
      <div>
        <button style={ghostBtn} onClick={() => setTesting(null)}>{t('sim.back')}</button>
        <TextSimulation doctor={doctorFromScenario(testing, 'test')} scenarioId={testing.id} onDone={() => setTesting(null)} />
      </div>
    )
  }

  if (form) {
    return (
      <div>
        <div style={{ ...labelStyle, marginTop: 0 }}>{editingId ? t('sim.edit') : t('sim.newTitle')}</div>
        {editingId && <div style={{ color: 'var(--ink-dim)', fontSize: 12 }}>{t('sim.editHint')}</div>}
        <label style={labelStyle}>{t('meth.name')}</label>
        <input style={inputStyle} value={form.name} maxLength={120} onChange={e => set('name', e.target.value)} />
        <label style={labelStyle}>{t('sim.area')}</label>
        <input style={inputStyle} value={form.therapeuticArea} onChange={e => set('therapeuticArea', e.target.value)} />
        {(packs.length > 0 || form.knowledgePackId) && <>
          <label style={labelStyle}>{t('sim.pack')}</label>
          <Select
            value={form.knowledgePackId} onChange={v => set('knowledgePackId', v)}
            options={[{ v: '', l: t('sim.packNone') }, ...packs.map(p => ({ v: p.id, l: `${p.name} (${p.productName})` })),
              ...(form.knowledgePackId && !packs.some(p => p.id === form.knowledgePackId) ? [{ v: form.knowledgePackId, l: t('sim.packMissing') }] : [])]}
          />
        </>}
        <label style={labelStyle}>{t('sim.specialty')}</label>
        <Select value={form.specialty} onChange={v => set('specialty', v)} options={SPECIALTY_ORDER.map(s => ({ v: s, l: specialtyName(s) }))} />
        <label style={labelStyle}>{t('sim.style')}</label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{STYLES.map(s => <button key={s} type="button" style={chip(form.style === s)} onClick={() => set('style', s)}>{styleName(s)}</button>)}</div>
        <label style={labelStyle}>{t('sim.difficulty')}</label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{SIM_DIFFICULTIES.map(d => <button key={d} type="button" style={chip(form.difficulty === d)} onClick={() => set('difficulty', d)}>{lbl('diff', d)}</button>)}</div>
        <label style={labelStyle}>{t('sim.purpose')}</label>
        <input style={inputStyle} value={form.visitPurpose} onChange={e => set('visitPurpose', e.target.value)} />
        <label style={labelStyle}>{t('sim.concerns')}</label>
        <textarea style={{ ...inputStyle, minHeight: 64 }} value={form.mainConcerns} onChange={e => set('mainConcerns', e.target.value)} />
        <label style={labelStyle}>{t('sim.objectives')}</label>
        <textarea style={{ ...inputStyle, minHeight: 64 }} value={form.learningObjectives} onChange={e => set('learningObjectives', e.target.value)} />
        <label style={labelStyle}>{t('sim.skills')}</label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{COMPETENCIES.map(c => <button key={c} type="button" style={chip(form.expectedCompetencies.includes(c))} onClick={() => set('expectedCompetencies', toggle(form.expectedCompetencies, c))}>{lbl('comp', c)}</button>)}</div>
        <label style={labelStyle}>{t('sim.language')}</label>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" style={chip(form.language === 'en')} onClick={() => set('language', 'en')}>{t('sim.english')}</button>
          <button type="button" style={chip(form.language === 'ar')} onClick={() => set('language', 'ar')}>{t('sim.arabicIraqi')}</button>
        </div>
        <label style={labelStyle}>{t('sim.time')}</label>
        <input style={{ ...inputStyle, maxWidth: 120 }} inputMode="numeric" value={form.availableTimeMin} onChange={e => set('availableTimeMin', e.target.value)} />

        <button type="button" style={{ ...ghostBtn, marginTop: 16 }} onClick={() => setMore(m => !m)}>{more ? t('sim.fewer') : t('sim.more')}</button>
        {more && <div>
          <label style={labelStyle}>{t('meth.desc')}</label>
          <textarea style={{ ...inputStyle, minHeight: 56 }} value={form.description} onChange={e => set('description', e.target.value)} />
          <label style={labelStyle}>{t('sim.product')}</label>
          <input style={inputStyle} value={form.productName} onChange={e => set('productName', e.target.value)} />
          <label style={labelStyle}>{t('sim.seniority')}</label>
          <Select value={form.seniority} onChange={v => set('seniority', v)} options={optsFor('sen', SENIORITIES)} />
          <label style={labelStyle}>{t('sim.relationship')}</label>
          <Select value={form.relationshipStage} onChange={v => set('relationshipStage', v)} options={optsFor('rel', RELATIONSHIP_STAGES)} />
          <label style={labelStyle}>{t('sim.attitude')}</label>
          <Select value={form.adoptionAttitude} onChange={v => set('adoptionAttitude', v)} options={optsFor('att', ADOPTION_ATTITUDES)} />
          <label style={labelStyle}>{t('sim.hidden')}</label>
          <input style={inputStyle} value={form.hiddenConcern} onChange={e => set('hiddenConcern', e.target.value)} />
          <label style={labelStyle}>{t('sim.competitor')}</label>
          <input style={inputStyle} value={form.competitorSituation} onChange={e => set('competitorSituation', e.target.value)} />
          <label style={labelStyle}>{t('sim.patients')}</label>
          <input style={inputStyle} value={form.patientPopulation} onChange={e => set('patientPopulation', e.target.value)} />
          <label style={labelStyle}>{t('sim.nextStep')}</label>
          <input style={inputStyle} value={form.desiredNextStep} onChange={e => set('desiredNextStep', e.target.value)} />
          <label style={labelStyle}>{t('sim.required')}</label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{OBJECTION_TYPES.map(o => <button key={o} type="button" style={chip(form.required.includes(o))} onClick={() => setForm(f => f && ({ ...f, required: toggle(f.required, o), optional: f.optional.filter(x => x !== o) }))}>{objName(o)}</button>)}</div>
          <label style={labelStyle}>{t('sim.optional')}</label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{OBJECTION_TYPES.filter(o => !form.required.includes(o)).map(o => <button key={o} type="button" style={chip(form.optional.includes(o))} onClick={() => set('optional', toggle(form.optional, o))}>{objName(o)}</button>)}</div>
          <label style={labelStyle}>{t('sim.focus')}</label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{BEHAVIORS.map(b => <button key={b} type="button" style={chip(form.focus.includes(b))} onClick={() => set('focus', toggle(form.focus, b))}>{behName(b)}</button>)}</div>
          <label style={labelStyle}>{t('sim.coach')}</label>
          <textarea style={{ ...inputStyle, minHeight: 56 }} value={form.coachInstructions} onChange={e => set('coachInstructions', e.target.value)} />
        </div>}

        {errors.length > 0 && <ul role="alert" style={{ color: 'var(--red)', fontSize: 12.5, margin: '12px 0 0', paddingInlineStart: 18 }}>{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
        <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
          <button style={primaryBtn} disabled={busy} onClick={save}>{busy ? t('kp.saving') : t('scn.save')}</button>
          <button style={ghostBtn} onClick={() => { setForm(null); setEditingId(null); setErrors([]) }}>{t('assign.cancel')}</button>
        </div>
      </div>
    )
  }

  return (
    <div>
      <button style={primaryBtn} onClick={() => { setForm(EMPTY); setEditingId(null); setMore(false); setErrors([]) }}>{t('sim.new')}</button>
      {errors.length > 0 && <ul role="alert" style={{ color: 'var(--red)', fontSize: 12.5, paddingInlineStart: 18 }}>{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
      {list === null && <div style={{ color: 'var(--ink-dim)', marginTop: 12 }}>{t('pin.loading')}</div>}
      {list?.length === 0 && <div style={{ color: 'var(--ink-dim)', marginTop: 12, fontSize: 13 }}>{t('sim.none')}</div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 14 }}>
        {list?.map(s => {
          const preview = previewId === s.id ? previewFor(s) : null
          return (
            <div key={s.id} style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <strong>{s.name}</strong>
                <span style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '.15em', textTransform: 'uppercase', color: STATUS_COLOR[s.status] }}>{t(`scn.status.${s.status}`)}</span>
              </div>
              <div style={{ color: 'var(--ink-dim)', fontSize: 12.5, margin: '4px 0 10px' }}>{styleName(s.physician.style)} · {lbl('diff', s.difficulty)} · {s.language === 'ar' ? t('voice.lang.ar') : t('voice.lang.en')} · {t('sim.min', { n: s.availableTimeMin })}</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button style={ghostBtn} onClick={() => setPreviewId(preview ? null : s.id)}>{preview ? t('sim.hidePreview') : t('sim.preview')}</button>
                <button style={ghostBtn} onClick={() => setTesting(s)}>{t('sim.test')}</button>
                <button style={ghostBtn} onClick={() => { const { id: _i, companyId: _c, status: _s, createdBy: _b, createdAt: _t, ...cfg } = s; void [_i, _c, _s, _b, _t]; setForm(toForm(cfg)); setEditingId(s.id); setMore(true); setErrors([]) }}>{t('kp.editBtn')}</button>
                <button style={ghostBtn} disabled={busy} onClick={() => duplicate(s.id)}>{t('sim.duplicate')}</button>
                {s.status !== 'approved' && s.status !== 'archived' && <button style={ghostBtn} disabled={busy} onClick={() => status(s.id, 'approved')}>{t('scn.approve')}</button>}
                {s.status === 'approved' && <button style={ghostBtn} disabled={busy} onClick={() => openAssign(s.id)}>{t('sim.assign')}</button>}
                {s.status === 'archived' ? <button style={ghostBtn} disabled={busy} onClick={() => status(s.id, 'draft')}>{t('sim.restore')}</button> : <button style={ghostBtn} disabled={busy} onClick={() => status(s.id, 'archived')}>{t('scn.archive')}</button>}
              </div>
              {preview && (
                <div style={{ marginTop: 10, fontSize: 12.5, lineHeight: 1.55 }}>
                  <div style={{ fontWeight: 700 }}>{preview.headline}</div>
                  <ul style={{ paddingInlineStart: 18, margin: '6px 0' }}>{[...preview.doctorBrief, ...preview.engine].map((l, i) => <li key={i}>{l}</li>)}</ul>
                  {preview.warnings.length > 0 && <ul style={{ paddingInlineStart: 18, margin: 0, color: 'var(--amber, #e8c060)' }}>{preview.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
                </div>
              )}
              {assigning === s.id && (
                <div style={{ marginTop: 10 }}>
                  <div style={labelStyle}>{t('sim.assignedTo')}</div>
                  {assignments.length === 0 && <div style={{ color: 'var(--ink-dim)', fontSize: 12.5 }}>{t('sim.nobody')}</div>}
                  {assignments.map(a => (
                    <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '4px 0' }}>
                      <span>{a.assigneeRepId ? (reps.find(r => r.id === a.assigneeRepId)?.name ?? t('dash.rep')) : t('sim.wholeCompany')}</span>
                      <button style={ghostBtn} onClick={() => removeAssignment(s.id, a.id)}>{t('kp.remove')}</button>
                    </div>
                  ))}
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <select value={assignee} onChange={e => setAssignee(e.target.value)} style={inputStyle}>
                      <option value="">{t('sim.wholeCompany')}</option>
                      {reps.map(r => <option key={r.id} value={r.id}>{r.name ?? t('dash.rep')}</option>)}
                    </select>
                    <button style={primaryBtn} disabled={busy} onClick={() => addAssignment(s.id)}>{t('sim.assign')}</button>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
