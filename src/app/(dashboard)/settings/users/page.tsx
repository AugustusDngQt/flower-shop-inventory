import { Suspense } from 'react'
import { PageLoader } from '@/components/ui/page-loader'
import { UsersWorkspace, type EmployeeRecord } from '@/components/settings/users-workspace'
import { requireStaff } from '@/lib/auth/session'

export default function UsersPage(props: Parameters<typeof UsersPageContent>[0]) {
  return (
    <Suspense fallback={<PageLoader message="Đang tải nhân sự…" variant="fullscreen" />}>
      <UsersPageContent {...props} />
    </Suspense>
  )
}

async function UsersPageContent({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; status?: string; modal?: string }>
}) {
  const [{ supabase }, query] = await Promise.all([requireStaff('OWNER'), searchParams])
  const { data: employees, error } = await supabase
    .from('profiles')
    .select('user_id, email, display_name, role, is_active, created_at')
    .order('created_at', { ascending: false })

  const records: EmployeeRecord[] = (employees ?? []).map((employee) => ({
    user_id: employee.user_id,
    email: employee.email,
    display_name: employee.display_name,
    role: employee.role === 'OWNER' ? 'OWNER' : 'EMPLOYEE',
    is_active: Boolean(employee.is_active),
    created_at: employee.created_at,
  }))

  const workspaceKey = [query.modal, query.status, query.error].map((v) => v ?? '').join('|')

  return (
    <UsersWorkspace
      employees={records}
      hasError={Boolean(error)}
      hasServiceKey={Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY)}
      initialError={query.error}
      initialModal={query.modal}
      initialStatus={query.status}
      key={workspaceKey}
    />
  )
}
