import { createClient } from '@supabase/supabase-js'
import { readLocalSupabaseConfig } from './support/local-supabase'

const ownerEmail = 'e2e-owner@flower-test.local'
const staffEmail = 'e2e-staff@flower-test.local'
const password = 'LocalOnly-E2E-2026!'
type E2EProfile = {
  user_id: string
  email: string
  display_name: string
  role: 'OWNER' | 'EMPLOYEE'
  is_active: boolean
}
type E2EDatabase = {
  public: {
    Tables: {
      profiles: {
        Row: E2EProfile
        Insert: E2EProfile
        Update: Partial<E2EProfile>
        Relationships: []
      }
    }
    Views: Record<never, never>
    Functions: Record<never, never>
    Enums: Record<never, never>
    CompositeTypes: Record<never, never>
  }
}
type AdminSupabaseClient = ReturnType<typeof createClient<E2EDatabase>>

async function ensureUser(
  admin: AdminSupabaseClient,
  email: string,
  displayName: string,
  role: 'OWNER' | 'EMPLOYEE',
) {
  const { data: listed, error: listError } = await admin.auth.admin.listUsers({ perPage: 1000 })
  if (listError) throw listError
  const existing = listed.users.find((user) => user.email?.toLowerCase() === email)

  let userId = existing?.id
  if (existing) {
    const { error } = await admin.auth.admin.updateUserById(existing.id, {
      password,
      email_confirm: true,
      user_metadata: { display_name: displayName },
    })
    if (error) throw error
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: displayName },
    })
    if (error) throw error
    userId = data.user.id
  }

  if (!userId) throw new Error(`Could not prepare local E2E user ${email}`)
  const { error: profileError } = await admin.from('profiles').upsert({
    user_id: userId,
    email,
    display_name: displayName,
    role,
    is_active: true,
  })
  if (profileError) throw profileError
}

export default async function globalSetup() {
  const local = readLocalSupabaseConfig()
  const admin = createClient(local.apiUrl, local.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  await ensureUser(admin, ownerEmail, 'E2E Owner', 'OWNER')
  await ensureUser(admin, staffEmail, 'E2E Staff', 'EMPLOYEE')
}
