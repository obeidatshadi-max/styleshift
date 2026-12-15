import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { checkAuthRateLimits } from '@/lib/auth-rate-limit'
import { clientIp } from '@/lib/rate-limit'
import { isMobileRepEmail } from '@/lib/rep-pin'

export async function POST(request: Request) {
  if (!(await checkAuthRateLimits([{ bucket: 'manager-signup', key: clientIp(request), limit: 5 }])))
    return NextResponse.json({ error: 'Too many attempts. Try again in a few minutes.', code: 'tooMany' }, { status: 429 })

  const { email, password } = await request.json()
  if (!email?.trim() || !password)
    return NextResponse.json({ error: 'Email and password required', code: 'missing' }, { status: 400 })
  // That domain is the hidden login of PIN reps; letting anyone register an address on it would let
  // them claim a colleague's mobile number in advance.
  if (isMobileRepEmail(email.trim()))
    return NextResponse.json({ error: 'Please use a different email address.', code: 'badEmail' }, { status: 400 })
  if (password.length < 6)
    return NextResponse.json({ error: 'Password must be at least 6 characters.', code: 'shortPassword' }, { status: 400 })

  const admin = createAdminClient()

  // Create an already-confirmed manager account server-side. Unlike the client
  // auth.signUp flow this sends NO confirmation email, so it never touches
  // Supabase's tiny built-in email quota (the 2/hr cap that locked everyone out).
  // The client then signs in with the password — no SMTP anywhere in the path.
  const { data: created, error } = await admin.auth.admin.createUser({
    email: email.trim(),
    password,
    email_confirm: true,
  })

  if (error) {
    const already = /already|registered|exists/i.test(error.message)
    return NextResponse.json(
      { error: already ? 'An account with this email already exists. Please sign in.' : error.message, code: already ? 'emailTaken' : /email/i.test(error.message) ? 'badEmail' : 'generic' },
      { status: already ? 409 : 400 }
    )
  }

  // No DB trigger creates the profiles row — insert it explicitly so
  // /api/onboarding's UPDATE (role → manager, company_id → new company)
  // has a row to land on instead of silently matching zero rows.
  const { error: profileError } = await admin.from('profiles').insert({ id: created.user.id })
  if (profileError) {
    await admin.auth.admin.deleteUser(created.user.id)
    return NextResponse.json({ error: 'Failed to create profile. Please try again.' }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}
