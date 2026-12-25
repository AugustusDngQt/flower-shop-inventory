'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireStaff } from '@/lib/auth/session'
import { createAdminClient } from '@/lib/supabase/admin'

export async function inviteEmployee(formData: FormData) {
  await requireStaff('OWNER')
  const email = String(formData.get('email') ?? '').trim().toLowerCase()
  const displayName = String(formData.get('display_name') ?? '').trim()
  if (!email || !email.includes('@')) redirect('/settings/users?modal=invite&error=invalid-email')
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) redirect('/settings/users?modal=invite&error=missing-service-key')

  const admin = createAdminClient()
  const { error } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { display_name: displayName },
  })
  if (error) redirect('/settings/users?modal=invite&error=invite-failed')
  revalidatePath('/settings/users')
  redirect('/settings/users?status=invited')
}

export async function setEmployeeActive(userId: string, isActive: boolean) {
  const { supabase } = await requireStaff('OWNER')
  const { error } = await supabase.rpc('set_employee_active', {
    p_user_id: userId,
    p_is_active: isActive,
  })
  if (error) redirect('/settings/users?error=update-failed')
  revalidatePath('/settings/users')
  redirect('/settings/users?status=updated')
}
