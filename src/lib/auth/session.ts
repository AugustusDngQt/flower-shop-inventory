import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export type StaffRole = 'OWNER' | 'EMPLOYEE'

export type StaffProfile = {
  user_id: string
  email: string
  display_name: string
  role: StaffRole
  is_active: boolean
}

export async function getCurrentStaff() {
  // Session data is tied to the incoming request. Keep Supabase's expiry check
  // (which reads Date.now()) out of static and runtime prerenders.
  await connection()
  const supabase = await createClient()
  const { data: { user }, error: userError } = await supabase.auth.getUser()
  if (userError || !user) return null

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('user_id, email, display_name, role, is_active')
    .eq('user_id', user.id)
    .maybeSingle()

  if (profileError || !profile || !profile.is_active) return null
  return { supabase, user, profile: profile as StaffProfile }
}

export async function requireStaff(role?: StaffRole) {
  const staff = await getCurrentStaff()
  if (!staff) redirect('/sign-in')
  if (role && staff.profile.role !== role) redirect('/')
  return staff
}
