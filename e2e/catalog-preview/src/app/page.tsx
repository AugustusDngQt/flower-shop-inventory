'use client'

import { useMemo } from 'react'
import { DashboardOverview } from '@/components/dashboard/dashboard-overview'
import { usePreviewStore } from '@preview/lib/preview-role-context'

export default function PreviewDashboardPage() {
  const { role, materials, products, stockSummary, history, sales } = usePreviewStore()

  const activeMaterials = useMemo(() => materials.filter((m) => m.is_active), [materials])
  const activeProducts = useMemo(() => products.filter((p) => p.is_active), [products])

  const salesToday = sales.rows.reduce((sum, s) => sum + (s.total_amount ?? 0), 0)
  const costToday = sales.rows.reduce((sum, s) => sum + (s.total_cost ?? 0), 0)
  const grossToday = sales.rows.reduce((sum, s) => sum + (s.gross_profit ?? 0), 0)

  const chart = [
    { label: 'T3', revenue: 0, cost: 0, current: false },
    { label: 'T4', revenue: 0, cost: 0, current: false },
    { label: 'T5', revenue: 0, cost: 0, current: false },
    { label: 'T6', revenue: 0, cost: 0, current: false },
    { label: 'T7', revenue: 0, cost: 0, current: false },
    { label: 'CN', revenue: 0, cost: 0, current: false },
    { label: 'Hôm nay', revenue: salesToday, cost: costToday, current: true },
  ]

  return (
    <DashboardOverview
      chart={chart}
      costToday={costToday}
      displayName={role === 'owner' ? 'Chủ tiệm Minh Anh' : 'Nhân viên Thanh Hương'}
      grossToday={grossToday}
      materialCount={activeMaterials.length}
      productCount={activeProducts.length}
      recentHistory={history.rows.slice(0, 7)}
      role={role}
      salesToday={salesToday}
      stockSummary={stockSummary}
      todayOrderCount={sales.rows.length}
      useDirectLinksForWorkflow
    />
  )
}
