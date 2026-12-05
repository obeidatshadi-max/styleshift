import { getAuthUser } from '@/lib/auth-user'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { checkRateLimit } from '@/lib/rate-limit'

export async function POST(request: Request) {
  const supabase = await createClient()
  const user = await getAuthUser(supabase)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // Authenticated already, but still brute-forceable across companies' invite codes.
  if (!(await checkRateLimit('invite', user.id, 15, 600)))
    return NextResponse.json({ error: 'Too many attempts. Try again in a few minutes.' }, { status: 429 })

  const { code } = await request.json()
  if (!code) return NextResponse.json({ error: 'Invite code required' }, { status: 400 })

  const admin = createAdminClient()

  // Joining by code is only for an account that is not yet in a team. Without
  // this, a manager who used a code was turned into a rep and lost their
  // dashboard (the admin client skips the profile trigger).
  const { data: profile } = await admin
    .from('profiles')
    .select('company_id, role, display_name')
    .eq('id', user.id)
    .maybeSingle()
  if (!profile) return NextResponse.json({ error: 'Account profile not found. Please sign out and sign in again.' }, { status: 409 })
  if (profile.company_id || profile.role === 'manager')
    return NextResponse.json({ error: 'You already belong to a team.' }, { status: 409 })

  const { data: company, error: companyError } = await admin
    .from('companies')
    .select('id, name, plan')
    .eq('invite_code', code)
    .single()

  if (companyError || !company) return NextResponse.json({ error: 'Invalid invite code' }, { status: 404 })

  // Enforce Free plan rep limit (max 10)
  if (company.plan === 'free') {
    const { count } = await admin
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('company_id', company.id)
      .eq('role', 'rep')
    if ((count ?? 0) >= 10) return NextResponse.json({ error: 'Team is full. Ask your manager to upgrade.' }, { status: 403 })
  }

  // `is('company_id', null)` repeats the check above inside the write.
  const { data: updated, error: updateError } = await admin
    .from('profiles')
    // Keep the name the rep already chose; fall back to the email's first part only when there is none.
    .update({ company_id: company.id, role: 'rep', display_name: profile.display_name?.trim() || user.email?.split('@')[0] })
    .eq('id', user.id)
    .is('company_id', null)
    .select('id')

  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 })
  if (!updated?.length) return NextResponse.json({ error: 'You already belong to a team.' }, { status: 409 })

  return NextResponse.json({ company })
}
