'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireStaff } from '@/lib/auth/session'

export async function createExpense(formData: FormData) {
  const { supabase } = await requireStaff('OWNER')
  const idempotencyKey = String(formData.get('idempotency_key') ?? '')
  const expenseDate = String(formData.get('expense_date') ?? '')
  const category = String(formData.get('category') ?? '')
  const amount = Number(formData.get('amount'))
  const description = String(formData.get('description') ?? '').trim()
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idempotencyKey)
    || !Number.isFinite(amount) || amount <= 0 || !description) redirect('/expenses?modal=create&error=invalid')
  const { error } = await supabase.rpc('create_operating_expense', {
    p_idempotency_key: idempotencyKey,
    p_expense_date: expenseDate || null,
    p_category: category,
    p_amount: amount,
    p_description: description,
  })
  if (error) redirect('/expenses?modal=create&error=save-failed')
  revalidatePath('/expenses')
  revalidatePath('/reports')
  revalidatePath('/')
  redirect('/expenses?status=saved')
}

export async function voidExpense(expenseId: string, formData: FormData) {
  const { supabase } = await requireStaff('OWNER')
  const reason = String(formData.get('reason') ?? '').trim()
  if (!reason) redirect(`/expenses?modal=void&id=${expenseId}&error=reason-required`)
  const { error } = await supabase.rpc('void_operating_expense', {
    p_expense_id: expenseId,
    p_reason: reason,
  })
  if (error) redirect(`/expenses?modal=void&id=${expenseId}&error=void-failed`)
  revalidatePath('/expenses')
  revalidatePath('/reports')
  revalidatePath('/')
  redirect('/expenses?status=voided')
}
