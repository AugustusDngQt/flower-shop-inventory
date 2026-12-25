'use client'

import Link from 'next/link'
import { Fragment } from 'react'
import { usePathname } from 'next/navigation'
import {
  Archive,
  BookOpen,
  Boxes,
  ChartNoAxesCombined,
  ClipboardList,
  History,
  LayoutDashboard,
  PackagePlus,
  ReceiptText,
  Scissors,
  UsersRound,
} from 'lucide-react'

const navigation = [
  { label: 'Tổng quan', href: '/', icon: LayoutDashboard, ownerOnly: false },
  { label: 'Nhập hàng', href: '/receipts', icon: PackagePlus, ownerOnly: false },
  { label: 'Hàng hóa', href: '/goods', icon: Boxes, ownerOnly: false },
  { label: 'Làm sản phẩm', href: '/production', icon: Scissors, ownerOnly: false },
  { label: 'Công thức', href: '/production/recipes', icon: BookOpen, ownerOnly: true },
  { label: 'Bán hàng', href: '/sales', icon: ClipboardList, ownerOnly: false },
  { label: 'Danh mục & tồn kho', href: '/inventory', icon: Archive, ownerOnly: false },
  { label: 'Lịch sử kho', href: '/inventory/history', icon: History, ownerOnly: false },
  { label: 'Doanh thu', href: '/reports', icon: ChartNoAxesCombined, ownerOnly: false },
  { label: 'Chi phí vận hành', href: '/expenses', icon: ReceiptText, ownerOnly: false },
  { label: 'Nhân viên', href: '/settings/users', icon: UsersRound, ownerOnly: true },
]

export function DashboardNavigation({ role }: { role: 'OWNER' | 'EMPLOYEE' }) {
  const pathname = usePathname()

  return (
    <nav className="main-nav dashboard-nav" aria-label="Điều hướng chính">
      <p className="nav-label">VẬN HÀNH</p>
      {navigation
        .filter((item) => !item.ownerOnly || role === 'OWNER')
        .map(({ label, href, icon: Icon }) => {
          const active =
            href === '/'
              ? pathname === '/'
              : href === '/production'
                ? pathname === '/production'
                : href === '/inventory'
                  ? pathname === '/inventory'
                  : pathname === href || pathname.startsWith(`${href}/`)

          return (
            <Fragment key={href}>
              {href === '/inventory' || href === '/settings/users' ? (
                <span className="nav-divider" aria-hidden="true" />
              ) : null}
              <Link
                aria-current={active ? 'page' : undefined}
                className={`nav-link${active ? ' is-active' : ''}`}
                href={href}
                prefetch={false}
                title={label}
              >
                <Icon aria-hidden="true" className="icon" />
                <span>{label}</span>
              </Link>
            </Fragment>
          )
        })}
    </nav>
  )
}
