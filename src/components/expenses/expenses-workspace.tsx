'use client'

import { useState } from 'react'
import { CirclePlus, ReceiptText } from 'lucide-react'
import { createExpense, voidExpense } from '@/app/(dashboard)/expenses/actions'
import { PageSheet } from '@/components/dashboard/page-sheet'
import { PageTitle } from '@/components/dashboard/page-title'
import { IdempotentForm } from '@/components/forms/idempotent-form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { clearModalQueryParams } from '@/lib/client/modal-query'
import { formatCurrency } from '@/lib/domain/format'

const categoryLabels: Record<string, string> = {
  rent: 'Thuê mặt bằng',
  wages: 'Lương',
  delivery: 'Giao hàng',
  utilities: 'Điện nước',
  fees: 'Phí dịch vụ',
  other: 'Khác',
}

export type ExpenseRecord = {
  id: string
  expense_date: string
  category: string
  amount: number
  description: string
  created_at: string
  voided_at: string | null
  void_reason: string | null
}

type ExpenseModal = 'create' | 'void' | null

function parseModal(value?: string): ExpenseModal {
  return value === 'create' || value === 'void' ? value : null
}

export function ExpensesWorkspace({
  expenses,
  defaultDate,
  isOwner,
  hasError,
  initialModal,
  initialId,
  initialStatus,
  initialError,
}: {
  expenses: ExpenseRecord[]
  defaultDate: string
  isOwner: boolean
  hasError: boolean
  initialModal?: string
  initialId?: string
  initialStatus?: string
  initialError?: string
}) {
  const [modal, setModal] = useState<ExpenseModal>(() => parseModal(initialModal))
  const [activeId, setActiveId] = useState<string | undefined>(initialId)
  const [error, setError] = useState<string | undefined>(initialError)

  function openModal(nextModal: Exclude<ExpenseModal, null>, id?: string) {
    setModal(nextModal)
    setActiveId(id)
    setError(undefined)
  }

  function closeModal() {
    clearModalQueryParams()
    setModal(null)
    setActiveId(undefined)
    setError(undefined)
  }

  const activeExpenses = expenses.filter((expense) => !expense.voided_at)
  const total = activeExpenses.reduce((sum, expense) => sum + expense.amount, 0)
  const selectedExpense = activeId ? expenses.find((expense) => expense.id === activeId) : undefined

  return (
    <>
      <PageTitle
        eyebrow="SỔ CHI PHÍ / VẬN HÀNH"
        title="Chi phí cửa hàng"
        description="Ghi các khoản chi đã khai báo để tính lãi ròng tạm tính trong báo cáo."
        action={
          isOwner ? (
            <Button className="primary-link" onClick={() => openModal('create')} type="button">
              <CirclePlus aria-hidden="true" size={16} /> Ghi khoản chi
            </Button>
          ) : null
        }
      />

      {initialStatus === 'saved' ? <p className="inline-success" role="status">Đã ghi chi phí.</p> : null}
      {initialStatus === 'voided' ? <p className="inline-success" role="status">Đã hủy khoản chi và lưu lý do.</p> : null}
      {error && !modal ? <p className="inline-error" role="alert">Không thực hiện được. Kiểm tra số tiền và lý do.</p> : null}
      {hasError ? <p className="inline-error" role="alert">Không tải được chi phí. Kiểm tra migration Supabase.</p> : null}

      <section className="expense-summary-row garden-expense-summary">
        <article className="metric-card">
          <div className="metric-icon rose"><ReceiptText aria-hidden="true" size={17} /></div>
          <div className="metric-topline"><span>Đã ghi nhận</span></div>
          <strong className="metric-value">{activeExpenses.length}</strong>
          <span className="metric-note">Khoản chi còn hiệu lực</span>
        </article>
        <article className="expense-note">
          <span className="metric-icon butter"><ReceiptText aria-hidden="true" size={17} /></span>
          <span>
            Tổng chi đã khai báo
            <strong>{formatCurrency(total)}</strong>
            <small>Khoản chưa nhập không nằm trong báo cáo lãi ròng.</small>
          </span>
        </article>
      </section>

      <section className="panel garden-list-panel">
        <div className="garden-list-toolbar">
          <div className="garden-list-summary">
            <strong>{expenses.length} khoản chi</strong>
            <span>·</span>
            <span>Sổ chi phí cửa hàng</span>
          </div>
        </div>
        <div className="expense-list garden-expense-list">
          {expenses.map((expense) => (
            <article className={`expense-row${expense.voided_at ? ' is-voided' : ''}`} key={expense.id}>
              <div>
                <strong>{categoryLabels[expense.category] ?? expense.category}</strong>
                <span>{expense.description}</span>
                <small>{expense.expense_date}</small>
                {expense.voided_at ? <em>Đã hủy: {expense.void_reason}</em> : null}
              </div>
              <strong>{formatCurrency(expense.amount)}</strong>
              {isOwner && !expense.voided_at ? (
                <button
                  className="table-action"
                  onClick={() => openModal('void', expense.id)}
                  type="button"
                >
                  Hủy khoản chi
                </button>
              ) : null}
            </article>
          ))}
          {!expenses.length ? <p className="empty-copy garden-empty-state">Chưa ghi khoản chi nào.</p> : null}
        </div>
      </section>

      <PageSheet
        className="expense-sheet"
        closeHref="/expenses"
        description="Nhập khoản chi thực tế để đưa vào báo cáo lãi ròng tạm tính."
        eyebrow="SỔ CHI PHÍ / KHOẢN MỚI"
        onClose={closeModal}
        open={modal === 'create' && isOwner}
        title="Ghi nhận khoản chi"
      >
        {error ? <p className="inline-error" role="alert">Không lưu được. Kiểm tra ngày, nhóm, số tiền và mô tả.</p> : null}
        <IdempotentForm action={createExpense} className="stack-form garden-dialog-form">
          <div className="field-stack">
            <Label htmlFor="expense-date">Ngày chi</Label>
            <Input defaultValue={defaultDate} id="expense-date" name="expense_date" placeholder="yyyy-mm-dd" type="date" />
          </div>
          <div className="field-stack">
            <Label htmlFor="expense-category">Nhóm chi phí</Label>
            <Select defaultValue="other" name="category">
              <SelectTrigger className="w-full" id="expense-category">
                <SelectValue placeholder="Chọn nhóm chi phí" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="rent">Thuê mặt bằng</SelectItem>
                <SelectItem value="wages">Lương</SelectItem>
                <SelectItem value="delivery">Giao hàng</SelectItem>
                <SelectItem value="utilities">Điện nước</SelectItem>
                <SelectItem value="fees">Phí dịch vụ</SelectItem>
                <SelectItem value="other">Khác</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="field-stack">
            <Label htmlFor="expense-amount">Số tiền (đ)</Label>
            <Input id="expense-amount" min="1" name="amount" placeholder="Ví dụ: 150000" required step="1" type="number" />
          </div>
          <div className="field-stack">
            <Label htmlFor="expense-description">Mô tả</Label>
            <Textarea id="expense-description" name="description" placeholder="Ví dụ: Phí giao hoa quận 1 hoặc tiền điện tháng" required rows={3} />
          </div>
          <div className="form-actions">
            <Button size="lg" type="submit">Lưu khoản chi</Button>
          </div>
        </IdempotentForm>
      </PageSheet>

      <PageSheet
        className="expense-sheet"
        closeHref="/expenses"
        description="Hủy không xóa lịch sử; ghi rõ lý do để báo cáo loại khoản này ra."
        eyebrow="SỔ CHI PHÍ / ĐIỀU CHỈNH"
        onClose={closeModal}
        open={modal === 'void' && Boolean(selectedExpense) && !selectedExpense?.voided_at && isOwner}
        title="Hủy khoản chi"
      >
        {selectedExpense ? (
          <>
            {error ? <p className="inline-error" role="alert">Không thể hủy khoản chi. Kiểm tra lý do rồi thử lại.</p> : null}
            <div className="expense-void-summary">
              <strong>{categoryLabels[selectedExpense.category] ?? selectedExpense.category}</strong>
              <span>{selectedExpense.description}</span>
              <b>{formatCurrency(selectedExpense.amount)}</b>
            </div>
            <form action={voidExpense.bind(null, selectedExpense.id)} className="stack-form garden-dialog-form">
              <div className="field-stack">
                <Label htmlFor="void-reason">Lý do hủy</Label>
                <Textarea id="void-reason" name="reason" placeholder="Nhập lý do hủy khoản chi này…" required rows={3} />
              </div>
              <div className="form-actions">
                <Button size="lg" type="submit" variant="destructive">Hủy khoản chi</Button>
              </div>
            </form>
          </>
        ) : null}
      </PageSheet>
    </>
  )
}
