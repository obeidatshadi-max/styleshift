import { describe, expect, it } from 'vitest'
import { parseInviteCode } from './invite-code'

describe('parseInviteCode', () => {
  it('takes the code from a pasted team link', () => {
    expect(parseInviteCode('https://style-shift.netlify.app/invite/ab12cd34')).toBe('ab12cd34')
    expect(parseInviteCode('  style-shift.netlify.app/invite/ab12cd34/  ')).toBe('ab12cd34')
    expect(parseInviteCode('Join us: https://style-shift.netlify.app/invite/ab12cd34?x=1')).toBe('ab12cd34')
  })

  it('accepts the code on its own', () => {
    expect(parseInviteCode(' ab12cd34 ')).toBe('ab12cd34')
  })

  it('rejects empty text and text that cannot be a code', () => {
    expect(parseInviteCode('')).toBeNull()
    expect(parseInviteCode('   ')).toBeNull()
    expect(parseInviteCode('my manager said hi')).toBeNull()
    expect(parseInviteCode('ab')).toBeNull()
  })
})
