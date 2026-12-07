import { createHash } from 'node:crypto'

/**
 * Shared rules for the Iraqi Objection Bank routes (/api/objections/*). The page has no
 * accounts: each browser keeps a random secret key (X-Board-Key) and the table stores only
 * its SHA-256 hash.
 */

export const BOARD_KEY_RE = /^[A-Za-z0-9-]{32,64}$/
export const OBJECTION_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Private bucket for recordings the rep agreed to keep. */
export const OBJECTION_AUDIO_BUCKET = 'objection-audio'
/** About a minute of audio; the page stops recording at 60 seconds. */
export const MAX_OBJECTION_AUDIO_BYTES = 2 * 1024 * 1024

/** The browser's raw board key, or null when missing or malformed. */
export function boardKey(request: Request): string | null {
  const key = request.headers.get('x-board-key') ?? ''
  return BOARD_KEY_RE.test(key) ? key : null
}

/** Hash of the browser's board key, or null when the key is missing or malformed. */
export function ownerHash(request: Request): string | null {
  const key = boardKey(request)
  return key ? createHash('sha256').update(key).digest('hex') : null
}

/** File extension for a recorder MIME type. Whisper and browsers read the format from it. */
export function audioExtension(type: string): 'mp4' | 'ogg' | 'wav' | 'webm' {
  if (type.includes('mp4') || type.includes('aac') || type.includes('m4a')) return 'mp4'
  if (type.includes('ogg')) return 'ogg'
  if (type.includes('wav')) return 'wav'
  return 'webm'
}

/** What the doctor said (migration 20261206120000). Old pages send no kind: it is saved as 'objection'. */
export const OBJECTION_KINDS = ['objection', 'excuse', 'interest', 'comment'] as const
/** For an excuse only: what the rep thinks was really behind it. */
export const REAL_REASONS = ['price', 'no_time', 'other_company', 'no_trust', 'not_sure'] as const
/** Did the rep's reply work. Saved only when there is a reply. */
export const OUTCOMES = ['yes', 'a_little', 'no'] as const

export type ObjectionKind = (typeof OBJECTION_KINDS)[number]

/** Longest product name (migration 20261207120000). */
export const MAX_PRODUCT_LENGTH = 80

/** A product name as stored: trimmed, inner spaces collapsed. Empty when not given. */
export function cleanProduct(v: unknown): string {
  return typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : ''
}
