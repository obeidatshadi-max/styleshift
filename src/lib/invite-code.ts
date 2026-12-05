/**
 * A manager shares a team link like https://style-shift.netlify.app/invite/ab12cd34. A rep who
 * already has an account may paste the whole link, the code alone, or the link with spaces or a
 * trailing slash. Returns the code, or null when the text holds nothing that could be one.
 */
export function parseInviteCode(input: string): string | null {
  const text = input.trim()
  if (!text) return null
  const fromLink = /\/invite\/([A-Za-z0-9_-]+)/.exec(text)
  if (fromLink) return fromLink[1]
  return /^[A-Za-z0-9_-]{4,64}$/.test(text) ? text : null
}
