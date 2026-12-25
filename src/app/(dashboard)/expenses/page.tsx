import { Suspense } from 'react'
import { PageLoader } from '@/components/ui/page-loader'
import { ExpensesWorkspace, type ExpenseRecord } from '@/components/expenses/expenses-workspace'
import { requireStaff } from '@/lib/auth/session'

export default function ExpensesPage(props: Parameters<typeof ExpensesPageContent>[0]) {
  return (
    <Suspense fallback={<PageLoader message="Đang tải chi phí…" variant="fullscreen" />}>
      <ExpensesPageContent {...props} />
    </Suspense>
  )
}

async function ExpensesPageContent({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; status?: string; modal?: string; id?: string }>
}) {
  const [{ supabase, profile }, query] = await Promise.all([requireStaff(), searchParams])
  const { data: expenses, error } = await supabase
    .from('operating_expenses')
    .select('id, expense_date, category, amount, description, created_at, voided_at, void_reason')
    .order('expense_date', { ascending: false })
    .limit(100)

  const records: ExpenseRecord[] = (expenses ?? []).map((expense) => ({
    id: expense.id,
    expense_date: expense.expense_date,
    category: expense.category,
    amount: Number(expense.amount),
    description: expense.description,
    created_at: expense.created_at,
    voided_at: expense.voided_at ?? null,
    void_reason: expense.void_reason ?? null,
  }))

  const defaultDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
  const workspaceKey = [query.modal, query.status, query.error, query.id].map((v) => v ?? '').join('|')

  return (
    <ExpensesWorkspace
      defaultDate={defaultDate}
      expenses={records}
      hasError={Boolean(error)}
      initialError={query.error}
      initialId={query.id}
      initialModal={query.modal}
      initialStatus={query.status}
      isOwner={profile.role === 'OWNER'}
      key={workspaceKey}
    />
  )
}
