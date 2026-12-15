import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase-server'
import { createServerTimer, withServerTiming } from '@/lib/server-timing'
import { checkRateLimit, clientIp } from '@/lib/rate-limit'
import { canonicalMobile, MOBILE_RE, mobileLoginForms, repEmail, westernDigits } from '@/lib/rep-pin'

/**
 * Rep login: mobile number + PIN. The PIN was set at rep-join and lives in
 * Supabase as the account's password, so this is a normal password sign-in
 * under the hood — GoTrue verifies it, we never see or store it ourselves.
 *
 * Previously this endpoint returned a magiclink token_hash from the mobile
 * number alone, with no proof the caller held anything private — anyone who
 * knew a rep's number could sign in as them. Requiring the PIN closes that.
 *
 * One generic error for "unknown number" and "wrong PIN" — deliberately not
 * distinguishable, so this can't be used to enumerate which numbers are
 * registered reps.
 */
export async function POST(request: Request) {
  const timer = createServerTimer()
  const body = await request.json().catch(() => null)
  const mobile = typeof body?.mobile === 'string' ? body.mobile.trim() : ''
  const pin = typeof body?.pin === 'string' ? westernDigits(body.pin.trim()) : ''
  if (!mobile || !pin)
    return NextResponse.json({ error: 'Mobile number and PIN required', code: 'missing' }, { status: 400 })

  const number = canonicalMobile(mobile)
  if (!MOBILE_RE.test(number))
    return NextResponse.json({ error: 'Enter a valid mobile number', code: 'badMobile' }, { status: 400 })

  // Per IP first, and on its own: a blocked address must not go on using up other people's numbers,
  // or it could lock any rep out. It allows a training room that shares one address. Per number is
  // what stops someone guessing one rep's PIN from many addresses.
  if (!(await timer.time('ip', () => checkRateLimit('rep-login', clientIp(request), 30, 600))) || !(await timer.time('num', () => checkRateLimit('rep-login-number', number, 8, 600))))
    return NextResponse.json({ error: 'Too many attempts. Try again in a few minutes.', code: 'tooMany' }, { status: 429 })

  const supabase = await createClient()
  for (const form of mobileLoginForms(mobile)) {
    const { error } = await timer.time('auth', () => supabase.auth.signInWithPassword({ email: repEmail(form), password: pin }))
    if (!error) return withServerTiming(NextResponse.json({ ok: true }), timer)
    // Only a refused login is worth trying under the number's older form. Anything else (Auth down,
    // Auth's own rate limit) must not be reported as a wrong PIN.
    if (error.status === 429)
      return NextResponse.json({ error: 'Too many attempts. Try again in a few minutes.', code: 'tooMany' }, { status: 429 })
    if (error.status !== 400)
      return NextResponse.json({ error: 'Sign-in is not available right now. Try again.', code: 'generic' }, { status: 503 })
  }
  return NextResponse.json({ error: 'Incorrect mobile number or PIN.', code: 'badCreds' }, { status: 401 })
}
