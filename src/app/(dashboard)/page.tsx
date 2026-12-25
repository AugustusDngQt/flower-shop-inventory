import { Suspense } from 'react'
import { PageLoader } from '@/components/ui/page-loader'
import { DashboardOverview } from '@/components/dashboard/dashboard-overview'
import { requireStaff } from '@/lib/auth/session'
import type { SaleRow } from '@/lib/domain/catalog-contract'
import { loadCatalog, loadHistory, loadSales, loadStockSummary } from '@/lib/server/stock'

function currentNowMs() {
  return Date.now()
}

function localDate(nowMs: number, offsetDays = 0) {
  const date = new Date(nowMs + offsetDays * 86_400_000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(date)
}

function saleLocalDate(iso: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(iso))
}

async function loadAllSalesInRange(from: string, to: string): Promise<SaleRow[]> {
  const all: SaleRow[] = []
  let cursor: string | undefined
  do {
    const page = await loadSales({ from, to, cursor })
    all.push(...page.rows)
    cursor = page.nextCursor ?? undefined
  } while (cursor)
  return all
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<PageLoader message="Đang tải tổng quan…" variant="fullscreen" />}>
      <DashboardPageContent />
    </Suspense>
  )
}

async function DashboardPageContent() {
  const { profile } = await requireStaff()
  const nowMs = currentNowMs()
  const today = localDate(nowMs, 0)
  const startDay = localDate(nowMs, -6)
  const [catalog, stockSummary, historyResult, sales] = await Promise.all([
    loadCatalog(),
    loadStockSummary(),
    loadHistory(),
    loadAllSalesInRange(startDay, today),
  ])

  const todaySales = sales.filter((sale) => saleLocalDate(sale.sold_at) === today)
  const salesToday = todaySales.reduce((sum, sale) => sum + (sale.total_amount ?? 0), 0)
  const grossToday = todaySales.reduce((sum, sale) => sum + (sale.gross_profit ?? 0), 0)
  const costToday = todaySales.reduce((sum, sale) => sum + (sale.total_cost ?? 0), 0)

  const chart = Array.from({ length: 7 }, (_, index) => {
    const date = localDate(nowMs, index - 6)
    const daySales = sales.filter((sale) => saleLocalDate(sale.sold_at) === date)
    return {
      label: new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', weekday: 'short' })
        .format(new Date(`${date}T12:00:00+07:00`))
        .replace('.', ''),
      revenue: daySales.reduce((sum, sale) => sum + (sale.total_amount ?? 0), 0),
      cost: daySales.reduce((sum, sale) => sum + (sale.total_cost ?? 0), 0),
      current: index === 6,
    }
  })

  const displayName = profile.display_name || profile.email || 'bạn'

  return (
    <DashboardOverview
      chart={chart}
      costToday={costToday}
      displayName={displayName}
      grossToday={grossToday}
      materialCount={catalog.materials.length}
      productCount={catalog.products.length}
      recentHistory={historyResult.rows.slice(0, 7)}
      role={catalog.role}
      salesToday={salesToday}
      stockSummary={stockSummary}
      todayOrderCount={todaySales.length}
    />
  )
}
