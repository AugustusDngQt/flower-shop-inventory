'use client'

import { useState } from 'react'
import { CirclePlus, UserPlus, UsersRound } from 'lucide-react'
import { inviteEmployee, setEmployeeActive } from '@/app/(dashboard)/settings/users/actions'
import { PageSheet } from '@/components/dashboard/page-sheet'
import { PageTitle } from '@/components/dashboard/page-title'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { clearModalQueryParams } from '@/lib/client/modal-query'
import { formatDateTime } from '@/lib/domain/format'

export type EmployeeRecord = {
  user_id: string
  email: string
  display_name: string | null
  role: 'OWNER' | 'EMPLOYEE'
  is_active: boolean
  created_at: string
}

export function UsersWorkspace({
  employees,
  hasServiceKey,
  hasError,
  initialModal,
  initialStatus,
  initialError,
}: {
  employees: EmployeeRecord[]
  hasServiceKey: boolean
  hasError: boolean
  initialModal?: string
  initialStatus?: string
  initialError?: string
}) {
  const [modalOpen, setModalOpen] = useState(initialModal === 'invite')
  const [error, setError] = useState<string | undefined>(initialError)

  function openInvite() {
    setModalOpen(true)
    setError(undefined)
  }

  function closeInvite() {
    clearModalQueryParams()
    setModalOpen(false)
    setError(undefined)
  }

  return (
    <>
      <PageTitle
        eyebrow="TÀI KHOẢN NỘI BỘ / QUYỀN TRUY CẬP"
        title="Nhân viên"
        description="Mời nhân viên và quản lý quyền truy cập vào không gian cửa hàng."
        action={
          <Button onClick={openInvite} type="button">
            <CirclePlus aria-hidden="true" size={16} /> Mời nhân viên
          </Button>
        }
      />

      {initialStatus === 'invited' ? <p className="inline-success" role="status">Đã gửi lời mời đăng nhập.</p> : null}
      {initialStatus === 'updated' ? <p className="inline-success" role="status">Đã cập nhật quyền truy cập.</p> : null}
      {error && !modalOpen ? (
        <p className="inline-error" role="alert">Không thực hiện được. Kiểm tra thông tin và cấu hình email Supabase.</p>
      ) : null}
      {hasError ? <p className="inline-error" role="alert">Không tải được danh sách nhân viên.</p> : null}

      <section className="panel garden-list-panel">
        <div className="garden-list-toolbar">
          <div className="garden-list-summary">
            <strong>{employees.length} tài khoản</strong>
            <span>·</span>
            <span>Nhân viên cửa hàng</span>
          </div>
          <UsersRound aria-hidden="true" className="garden-toolbar-icon" size={18} />
        </div>
        <div className="employee-list garden-employee-list">
          {employees.map((employee) => (
            <article className="employee-row" key={employee.user_id}>
              <div className="employee-avatar" aria-hidden="true">
                {(employee.display_name || employee.email || 'NV').slice(0, 1).toUpperCase()}
              </div>
              <div className="employee-copy">
                <strong>{employee.display_name || employee.email || 'Nhân viên'}</strong>
                <span>{employee.email}</span>
                <small>{employee.role === 'OWNER' ? 'Chủ tiệm' : `Tạo ${formatDateTime(employee.created_at)}`}</small>
              </div>
              <span className={`status-pill ${employee.is_active ? 'is-active' : 'is-inactive'}`}>
                {employee.is_active ? 'Đang hoạt động' : 'Đã khóa'}
              </span>
              {employee.role === 'EMPLOYEE' ? (
                <form action={setEmployeeActive.bind(null, employee.user_id, !employee.is_active)}>
                  <Button size="sm" type="submit" variant={employee.is_active ? 'destructive' : 'sage-soft'}>
                    {employee.is_active ? 'Khóa' : 'Mở lại'}
                  </Button>
                </form>
              ) : null}
            </article>
          ))}
          {!employees.length ? <p className="empty-copy garden-empty-state">Chưa có tài khoản nhân viên.</p> : null}
        </div>
      </section>

      <PageSheet
        className="expense-sheet"
        closeHref="/settings/users"
        description="Gửi email mời nhân viên vào không gian quản lý cửa hàng."
        eyebrow="TÀI KHOẢN NỘI BỘ / MỜI NHÂN VIÊN"
        onClose={closeInvite}
        open={modalOpen}
        title="Mời nhân viên"
      >
        {error ? (
          <p className="inline-error" role="alert">Không thực hiện được. Kiểm tra email và cấu hình quản trị Supabase.</p>
        ) : null}
        <form action={inviteEmployee} className="stack-form garden-dialog-form">
          <div className="field-stack">
            <Label htmlFor="display-name">Tên hiển thị</Label>
            <Input id="display-name" name="display_name" placeholder="Ví dụ: Thanh Hương" />
          </div>
          <div className="field-stack">
            <Label htmlFor="employee-email">Email</Label>
            <Input autoComplete="email" id="employee-email" name="email" placeholder="ten@tiemhoa.vn" required type="email" />
          </div>
          <div className="form-actions">
            <Button size="lg" type="submit">
              <UserPlus aria-hidden="true" size={16} /> Gửi lời mời
            </Button>
          </div>
        </form>
        {!hasServiceKey ? (
          <p className="form-hint garden-service-key-note">Cần cấu hình khóa quản trị Supabase ở server để gửi lời mời.</p>
        ) : null}
      </PageSheet>
    </>
  )
}
