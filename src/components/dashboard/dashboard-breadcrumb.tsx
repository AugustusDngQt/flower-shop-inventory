'use client'

import Link from 'next/link'
import { ChevronRight, ClipboardList, Folder, House, Store } from 'lucide-react'
import { usePathname } from 'next/navigation'

const titles: Record<string, string> = {
  '/': 'Tổng quan',
  '/receipts': 'Nhập hàng',
  '/goods': 'Hàng hóa',
  '/production': 'Làm sản phẩm',
  '/production/recipes': 'Công thức',
  '/sales': 'Bán hàng',
  '/inventory': 'Danh mục & tồn kho',
  '/inventory/history': 'Lịch sử kho',
  '/reports': 'Doanh thu',
  '/expenses': 'Chi phí vận hành',
  '/settings/users': 'Nhân viên',
}

export function DashboardBreadcrumb() {
  const pathname = usePathname()
  const route = Object.keys(titles).filter((path) => path !== '/' && (pathname === path || pathname.startsWith(`${path}/`))).sort((a, b) => b.length - a.length)[0] ?? '/'
  const title = titles[route]
  const section = route === '/settings/users' ? 'Cài đặt' : route === '/reports' ? 'Báo cáo' : 'Vận hành'
  return (
    <nav aria-label="Đường dẫn" className="garden-context-breadcrumb">
      <Link aria-label="Về tổng quan" href="/"><House aria-hidden="true" size={18} /></Link>
      <ChevronRight aria-hidden="true" size={15} />
      <span className="breadcrumb-segment"><Store aria-hidden="true" size={18} /><span>Tiệm hoa của bạn</span></span>
      {route !== '/' ? <>
        <ChevronRight aria-hidden="true" size={15} />
        <span className="breadcrumb-segment"><ClipboardList aria-hidden="true" size={18} /><span>{section}</span></span>
      </> : null}
      <ChevronRight aria-hidden="true" size={15} />
      <span aria-current="page" className="breadcrumb-current"><Folder aria-hidden="true" size={18} /><strong>{title}</strong></span>
    </nav>
  )
}
