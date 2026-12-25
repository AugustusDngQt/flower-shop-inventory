import { Suspense } from 'react'
import { PageLoader } from '@/components/ui/page-loader'
import Link from 'next/link'
import { ChartNoAxesCombined, Download, Wallet } from 'lucide-react'
import { PageTitle } from '@/components/dashboard/page-title'
import { Input } from '@/components/ui/input'
import { requireStaff } from '@/lib/auth/session'
import { formatCurrency, formatQuantity } from '@/lib/domain/format'
import { loadStockSummary } from '@/lib/server/stock'

function validDate(value: string | undefined, fallback: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return fallback
  const parsed = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value ? fallback : value
}

export default function ReportsPage(props: Parameters<typeof ReportsPageContent>[0]) {
  return (
    <Suspense fallback={<PageLoader message="Đang tải báo cáo…" variant="fullscreen" />}>
      <ReportsPageContent {...props} />
    </Suspense>
  )
}

async function ReportsPageContent({
  searchParams,
}: {
  searchParams: Promise<{ start?: string; end?: string }>
}) {
  const [{ supabase }, query] = await Promise.all([requireStaff(), searchParams])
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
  const monthStart = `${today.slice(0, 7)}-01`
  const start = validDate(query.start, monthStart)
  const end = validDate(query.end, today)
  const startTime = new Date(`${start}T00:00:00+07:00`).toISOString()
  const endExclusive = new Date(new Date(`${end}T00:00:00+07:00`).getTime() + 86_400_000).toISOString()

  const [salesResult, expenseResult, flexibleResult, wasteResult, stockSummary] = await Promise.all([
    supabase.from('sales').select('total_amount, total_cost, gross_profit, sold_at').eq('status', 'posted').gte('sold_at', startTime).lt('sold_at', endExclusive),
    supabase.from('operating_expenses').select('amount').is('voided_at', null).gte('expense_date', start).lte('expense_date', end),
    supabase.from('manual_supply_uses').select('total_cost').gte('created_at', startTime).lt('created_at', endExclusive),
    supabase.from('inventory_movements').select('total_cost_snapshot').eq('movement_type', 'waste').gte('created_at', startTime).lt('created_at', endExclusive),
    loadStockSummary(),
  ])
  const sales = salesResult.data ?? []
  const revenue = sales.reduce((sum, sale) => sum + Number(sale.total_amount), 0)
  const cogs = sales.reduce((sum, sale) => sum + Number(sale.total_cost), 0)
  const grossProfit = sales.reduce((sum, sale) => sum + Number(sale.gross_profit), 0)
  const expenses = (expenseResult.data ?? []).reduce((sum, expense) => sum + Number(expense.amount), 0)
  const flexibleCost = (flexibleResult.data ?? []).reduce((sum, use) => sum + Number(use.total_cost), 0)
  const wasteCost = (wasteResult.data ?? []).reduce((sum, movement) => sum + Number(movement.total_cost_snapshot), 0)
  const netEstimate = grossProfit - expenses - flexibleCost - wasteCost
  const lowItems = stockSummary.lowItems
  const daySales = new Map<string, { revenue: number; cost: number }>()
  for (const sale of sales) {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(sale.sold_at))
    const current = daySales.get(day) ?? { revenue: 0, cost: 0 }
    current.revenue += Number(sale.total_amount)
    current.cost += Number(sale.total_cost)
    daySales.set(day, current)
  }
  const periodDays = Math.max(1, Math.round((new Date(`${end}T00:00:00Z`).getTime() - new Date(`${start}T00:00:00Z`).getTime()) / 86_400_000) + 1)
  const bucketDays = Math.max(1, Math.ceil(periodDays / 14))
  const chartDays = Array.from({ length: Math.ceil(periodDays / bucketDays) }, (_, index) => {
    const firstDay = new Date(new Date(`${start}T00:00:00Z`).getTime() + index * bucketDays * 86_400_000).toISOString().slice(0, 10)
    const lastDay = new Date(Math.min(new Date(`${end}T00:00:00Z`).getTime(), new Date(`${firstDay}T00:00:00Z`).getTime() + (bucketDays - 1) * 86_400_000)).toISOString().slice(0, 10)
    const total = { revenue: 0, cost: 0 }
    for (const [day, values] of daySales) {
      if (day >= firstDay && day <= lastDay) {
        total.revenue += values.revenue
        total.cost += values.cost
      }
    }
    return { label: bucketDays === 1 ? firstDay.slice(8) : `${firstDay.slice(8)}–${lastDay.slice(8)}`, ...total }
  })
  const chartMax = Math.max(1, ...chartDays.flatMap((day) => [day.revenue, day.cost]))

  return (
    <>
      <PageTitle eyebrow="BÁO CÁO / KHO VÀ LỢI NHUẬN" title="Kết quả kinh doanh" description="Doanh thu và giá vốn lấy từ giao dịch đã ghi; chi phí vận hành do chủ tiệm nhập thêm." />
      <section className="panel report-filter-panel"><form action="/reports" className="report-filter"><div className="field-stack"><LabelDate htmlFor="start">Từ ngày</LabelDate><Input defaultValue={start} id="start" name="start" placeholder="yyyy-mm-dd" type="date" /></div><div className="field-stack"><LabelDate htmlFor="end">Đến ngày</LabelDate><Input defaultValue={end} id="end" name="end" placeholder="yyyy-mm-dd" type="date" /></div><button className="primary-link" type="submit"><ChartNoAxesCombined aria-hidden="true" size={15} /> Xem báo cáo</button></form></section>

      <section className="metric-grid report-metrics" aria-label="Báo cáo kinh doanh">
        <article className="metric-card"><div className="metric-icon rose"><Wallet aria-hidden="true" size={17} /></div><div className="metric-topline"><span>Doanh thu</span></div><strong className="metric-value report-value">{formatCurrency(revenue)}</strong><span className="metric-note">Từ {sales.length} đơn đã hoàn tất</span></article>
        <article className="metric-card"><div className="metric-icon butter"><Download aria-hidden="true" size={17} /></div><div className="metric-topline"><span>Giá vốn hàng bán</span></div><strong className="metric-value report-value">{formatCurrency(cogs)}</strong><span className="metric-note">Gồm vật tư gắn với đơn bán</span></article>
        <article className="metric-card"><div className="metric-icon sage"><ChartNoAxesCombined aria-hidden="true" size={17} /></div><div className="metric-topline"><span>Lãi gộp</span></div><strong className="metric-value report-value">{formatCurrency(grossProfit)}</strong><span className="metric-note">Doanh thu trừ giá vốn</span></article>
      </section>

      <section className="panel garden-report-chart">
        <div className="garden-panel-heading"><div><p className="eyebrow">DOANH THU / GIÁ VỐN</p><h2>Biến động trong kỳ</h2></div><div className="chart-legend"><span><i /> Doanh thu</span><span><i className="legend-cost" /> Giá vốn</span></div></div>
        <div className="garden-bar-chart report-bar-chart" role="img" aria-label="Biểu đồ cột doanh thu và giá vốn trong kỳ đã chọn"><div className="garden-chart-grid"><span /><span /><span /><span /></div>{chartDays.map((day) => <div className="garden-chart-day" key={day.label}><div className="garden-chart-bars"><span className="garden-chart-bar revenue-bar" style={{ height: `${Math.max(day.revenue ? 6 : 0, day.revenue / chartMax * 100)}%` }} title={`Doanh thu ${formatCurrency(day.revenue)}`} /><span className="garden-chart-bar cost-bar" style={{ height: `${Math.max(day.cost ? 6 : 0, day.cost / chartMax * 100)}%` }} title={`Giá vốn ${formatCurrency(day.cost)}`} /></div><small>{day.label}</small></div>)}</div>
      </section>

      <section className="content-grid report-content-grid">
        <article className="panel profit-panel"><div className="panel-heading"><div><p className="eyebrow">SAU CHI PHÍ ĐÃ KHAI BÁO</p><h2>Lãi ròng tạm tính</h2></div><Wallet aria-hidden="true" /></div><strong className="profit-number">{formatCurrency(netEstimate)}</strong><p>Đã trừ {formatCurrency(expenses)} chi phí vận hành, {formatCurrency(flexibleCost)} vật tư dùng chưa gắn vào đơn, và {formatCurrency(wasteCost)} hao hụt ghi nhận.</p><div className="report-warning" role="note">Chưa bao gồm tiền thuê, lương hoặc chi phí khác nếu chưa được nhập. Đây là lãi tạm tính.</div></article>
        <article className="panel low-stock-panel"><div className="panel-heading"><div><p className="eyebrow">CẦN LƯU Ý</p><h2>Sắp hết hàng</h2></div></div>{lowItems.length ? <ul className="low-stock-list">{lowItems.map((item) => <li key={item.id}><span>{item.name} ({item.kind === 'material' ? 'Hàng hóa' : 'Sản phẩm'})</span><strong>{formatQuantity(item.quantity)} {item.unit}</strong></li>)}</ul> : <p className="empty-copy">Hiện không có mặt hàng nào chạm ngưỡng thấp.</p>}<Link className="secondary-link" href="/inventory?filter=low">Mở danh sách kho</Link></article>
      </section>
    </>
  )
}

function LabelDate({ htmlFor, children }: { htmlFor: string; children: string }) {
  return <label className="field-label" htmlFor={htmlFor}>{children}</label>
}
