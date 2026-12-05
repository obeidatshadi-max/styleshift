import { getAuthUser } from '@/lib/auth-user'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'

export async function POST(request: Request) {
  const supabase = await createClient()
  const user = await getAuthUser(supabase)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { companyName } = await request.json()
  if (!companyName?.trim()) return NextResponse.json({ error: 'Company name required' }, { status: 400 })

  const admin = createAdminClient()

  // A manager who already has a team and revisits /onboarding (bookmark,
  // back button, lost session) must not silently spawn a second company and
  // get their profile repointed away from the real one — return their
  // existing team instead of creating a duplicate.
  const { data: existingProfile } = await admin
    .from('profiles')
    .select('company_id, role')
    .eq('id', user.id)
    .single()

  if (existingProfile?.company_id && existingProfile.role === 'manager') {
    const { data: existingCompany, error: existingError } = await admin
      .from('companies')
      .select()
      .eq('id', existingProfile.company_id)
      .single()
    if (existingError) return NextResponse.json({ error: existingError.message }, { status: 500 })
    return NextResponse.json({ company: existingCompany })
  }

  // Only an account that is not yet in any team may create one. A rep who
  // already belongs to a team must not be able to leave it and make
  // themselves manager of a new one (this route writes with the admin
  // client, so the profile trigger does not stop it).
  if (!existingProfile) {
    return NextResponse.json({ error: 'Account profile not found. Please sign out and sign in again.' }, { status: 409 })
  }
  if (existingProfile.company_id) {
    return NextResponse.json({ error: 'You already belong to a team. Ask your manager for help.' }, { status: 403 })
  }

  const { data: company, error: companyError } = await admin
    .from('companies')
    .insert({ name: companyName.trim(), plan: 'free' })
    .select()
    .single()

  if (companyError) return NextResponse.json({ error: companyError.message }, { status: 500 })

  // `is('company_id', null)` repeats the check above inside the write, so a
  // profile that joined a team in between is left alone.
  const { data: updated, error: profileError } = await admin
    .from('profiles')
    .update({ company_id: company.id, role: 'manager', display_name: user.email?.split('@')[0] })
    .eq('id', user.id)
    .is('company_id', null)
    .select('id')

  if (profileError || !updated?.length) {
    await admin.from('companies').delete().eq('id', company.id)
    if (profileError) return NextResponse.json({ error: profileError.message }, { status: 500 })
    return NextResponse.json({ error: 'You already belong to a team. Ask your manager for help.' }, { status: 403 })
  }

  return NextResponse.json({ company })
}
