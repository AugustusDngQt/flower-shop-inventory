'use client'

import Link from 'next/link'
import { useEffect } from 'react'
import { Bell } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import type { StockSummary } from '@/lib/domain/catalog-contract'
import { DashboardReadError, fetchJson, freshness, queryKeys } from '@/lib/queries/policy'

export function StockNotification({ userId, role }: { userId: string; role: string }) {
  const router = useRouter()
  const client = useQueryClient()
  const query = useQuery({
    queryKey: queryKeys.stockSummary(userId, role),
    queryFn: ({ signal }) => fetchJson<StockSummary>('/api/dashboard/stock-summary', signal),
    staleTime: freshness.stockSummary,
  })
  useEffect(() => {
    if (query.error instanceof DashboardReadError && [401, 403].includes(query.error.status)) {
      client.clear()
      router.replace('/sign-in')
    }
  }, [client, query.error, router])
  const count = query.data?.lowStockCount ?? 0

  return (
    <Link aria-label={`Xem kho, ${count} mặt hàng sắp hết`} className="topbar-notifications" href="/inventory?filter=low" prefetch={false} title="Mặt hàng sắp hết">
      <Bell aria-hidden="true" size={20} />
      {count > 0 ? <span className="topbar-notification-count">{count > 9 ? '9+' : count}</span> : null}
    </Link>
  )
}
