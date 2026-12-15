// A rep who signs in with a mobile number has a hidden login email, <mobile>@s.styleshift.rep, and their
// 6-digit PIN is the account password (see /api/rep-join and /api/rep-login).

export const REP_EMAIL_DOMAIN = '@s.styleshift.rep'
export const PIN_LENGTH = 6

/** Arabic (٠-٩) and Persian (۰-۹) digits as 0-9: an Arabic phone keyboard types those. */
export const westernDigits = (s: string) =>
  s.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, c => String(c.charCodeAt(0) & 0xf))

/** The digits a person typed, without spaces, dashes, dots, brackets, plus signs or the invisible
 * direction marks that come along when a number is copied from an Arabic chat. */
const typedNumber = (mobile: string) =>
  westernDigits(mobile).replace(/[\s\-().+\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')

/**
 * One form for one phone. 0790…, 790…, +964 790… and 00964 790… are the same Iraqi number and all
 * become 0790…; Jordan (+962) works the same way. Any other country keeps its digits as typed.
 */
export function canonicalMobile(mobile: string): string {
  const n = typedNumber(mobile).replace(/^(?:00)+/, '')
  const local = /^(?:964)?0?(7\d{9})$/.exec(n) ?? /^(?:962)?0?(7\d{8})$/.exec(n)
  return local ? `0${local[1]}` : n
}

/** A full phone number in digits, once canonicalMobile has cleaned it. */
export const MOBILE_RE = /^\d{8,15}$/

/** Every other way the same number may be stored, from before numbers were unified, the usual ones
 * (964790…, 790…, 00964790…) first. Each of them is a spelling canonicalMobile turns into `canonical`. */
export function olderMobileForms(canonical: string): string[] {
  const country = /^07\d{9}$/.test(canonical) ? '964' : /^07\d{8}$/.test(canonical) ? '962' : null
  if (!country) return [`00${canonical}`]
  const rest = canonical.slice(1)
  return [`${country}${rest}`, rest, `00${country}${rest}`, `${country}0${rest}`, `00${country}0${rest}`, `00${rest}`, `00${canonical}`]
}

/**
 * The logins to try for a number, most likely first; rare older spellings open when typed the same
 * way again, so a wrong PIN does not cost eight tries. Accounts made before numbers were unified are
 * stored exactly as they were typed on the invite page, so those forms must keep working.
 */
export function mobileLoginForms(mobile: string): string[] {
  const main = canonicalMobile(mobile)
  return [...new Set([main, typedNumber(mobile), ...olderMobileForms(main).slice(0, 3)])]
}

export const repEmail = (mobile: string) => `${mobile}${REP_EMAIL_DOMAIN}`

export const isMobileRepEmail = (email: unknown): email is string =>
  typeof email === 'string' && email.toLowerCase().endsWith(REP_EMAIL_DOMAIN)

export const mobileFromEmail = (email: string) => email.slice(0, -REP_EMAIL_DOMAIN.length)

/** Too easy to guess: 000000, 123456, 654321. */
export function isWeakPin(pin: string): boolean {
  if (/^(\d)\1+$/.test(pin)) return true
  const d = [...pin].map(Number)
  const step = d[1] - d[0]
  return Math.abs(step) === 1 && d.every((x, i) => i === 0 || x - d[i - 1] === step)
}

/** A random 6-digit PIN, every digit equally likely (bytes above 249 are skipped so there is no bias). */
export function generatePin(random: (n: number) => Uint8Array): string {
  for (;;) {
    let pin = ''
    while (pin.length < PIN_LENGTH) {
      for (const b of random(16)) {
        if (b < 250 && pin.length < PIN_LENGTH) pin += String(b % 10)
      }
    }
    if (!isWeakPin(pin)) return pin
  }
}
