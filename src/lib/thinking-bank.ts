import { NextResponse } from 'next/server'

/**
 * Shared rules for the Smart Questions bank routes (/api/thinking/*), "شلون تفكّر؟".
 * Like the Objection Bank the page has no accounts: each browser keeps a random secret key
 * (sent as X-Board-Key, checked by boardKey/ownerHash in objection-board.ts) and the tables
 * store only its SHA-256 hash. The whole feature is off until THINKING_BANK_ENABLED=true,
 * so merging the code before the owner runs migration 20261219120000 breaks nothing.
 */

export const thinkingEnabled = () => process.env.THINKING_BANK_ENABLED === 'true'

export const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export const OFF = () => json({ error: 'Not found' }, 404)

/** Private bucket for recordings the rep agreed to keep. */
export const THINKING_AUDIO_BUCKET = 'thinking-audio'

/** Bump when the consent wording on thinking.html changes; stored with every answer. */
export const CONSENT_VERSION = '2026-12-19'

export const MODES = ['A', 'B', 'C', 'D'] as const
export type Mode = (typeof MODES)[number]
export const EXPOSURES = ['none', 'seen', 'unknown'] as const
export const INPUT_METHODS = ['typed', 'voice', 'voice_edited', 'none'] as const
export const REGISTERS = ['R1', 'R2', 'R3', 'R4', 'R5'] as const
export const REVIEW_STATUSES = ['pending', 'needs_review', 'approved', 'rejected', 'duplicate'] as const

export const REGIONS = ['', 'baghdad', 'north', 'kurdistan', 'west', 'middle_euphrates', 'south', 'outside_iraq'] as const
export const ROLES = ['', 'medical_rep', 'senior_rep', 'supervisor', 'manager', 'trainer', 'other'] as const
export const EXPERIENCE = ['', 'lt1', '1to3', '3to5', '5to10', 'gt10'] as const
export const LANGUAGE_MIX = ['', 'mostly_arabic', 'arabic_some_english', 'mixed', 'mostly_english'] as const

/** Trainer annotation markers (multiple per answer). */
export const LABELS = [
  'respect_status', 'permission', 'softening', 'learning', 'agreement_before_challenge', 'collaboration',
  'code_switching', 'evidence_seeking', 'excessive_deference', 'direct_question', 'indirect_question',
  'statement_not_question', 'leading', 'closed_question', 'open_question',
] as const

/** Trainer scales, each low / mid / high. No automated scores. */
export const SCALES = ['conciseness', 'formality', 'directness', 'warmth', 'assertiveness', 'deference', 'suitability'] as const
/** Observed visit context the trainer can note. */
export const CONTEXT_FIELDS = ['physician_behavior', 'time', 'relationship', 'objection', 'visit_stage', 'disagreement'] as const

/** Kinds a participant may answer in each mode. */
export const MODE_KINDS: Record<Mode, readonly string[]> = {
  C: ['situation', 'extra_scenario'],
  D: ['situation', 'base_situation'],
  B: ['worksheet', 'practice', 'alternate'],
  A: ['worksheet', 'practice', 'alternate'],
}

export interface ItemRow {
  id: string
  skill: string | null
  code: string
  kind: string
  version: number
  text_ar: string
  text_ar_f: string
  trainer_text_ar: string
  trainer_text_ar_f: string
  trainer_only: boolean
  review_status: string
  approved_version: number | null
  meta?: Record<string, unknown>
}

/** An approval counts only for the version it was given to. */
export const isApproved = (r: Pick<ItemRow, 'review_status' | 'approved_version' | 'version'>) =>
  r.review_status === 'approved' && r.approved_version === r.version

/** What a participant reads: the trainer's revision when there is one, else the source wording. */
export function displayText(r: ItemRow, form: 'm' | 'f' = 'm'): string {
  const m = r.trainer_text_ar || r.text_ar
  if (form === 'f') return r.trainer_text_ar_f || r.text_ar_f || m
  return m
}

/** The participant view of an item: no skill names, no style labels, no sample answers, no notes. */
export function publicItem(r: ItemRow) {
  return {
    id: r.id,
    // A group number, not a name: lets the page offer one item per skill without naming it.
    g: r.skill ? String(['clarity', 'accuracy', 'precision', 'relevance', 'depth', 'breadth', 'logic', 'significance', 'fairness'].indexOf(r.skill) + 1).padStart(2, '0') : '',
    kind: r.kind,
    code: r.kind === 'register' ? r.code : '',
    v: r.version,
    t: displayText(r, 'm'),
    tf: displayText(r, 'f'),
  }
}

/**
 * A search copy only: the stored answer keeps the rep's Iraqi spelling and English terms.
 * Drops diacritics and tatweel, folds alef/ya/ta marbuta forms and Persian letters, lowercases Latin.
 */
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ی/g, 'ي')
    .replace(/ک/g, 'ك')
    .replace(/گ/g, 'ك')
    .replace(/چ/g, 'ج')
    .replace(/ڤ/g, 'ف')
    .replace(/پ/g, 'ب')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[،؛؟!?.,;:"'()«»\-]/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** A value from a fixed list; undefined when not given, false when given but unknown. */
export function pickFrom<T extends string>(list: readonly T[], v: unknown): T | undefined | false {
  if (v === undefined || v === null) return undefined
  return list.includes(v as T) ? (v as T) : false
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const ITEM_ID_RE = /^[A-Z0-9-]{1,16}$/

/** A CSV cell that a spreadsheet will not run as a formula. */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : Array.isArray(v) ? v.join('|') : typeof v === 'object' ? JSON.stringify(v) : String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
