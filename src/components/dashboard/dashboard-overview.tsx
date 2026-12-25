'use client'

import Link from 'next/link'
import { ArrowRight, Boxes, ChartNoAxesCombined, PackagePlus, Scissors, ShoppingBag, Sparkles, Wallet } from 'lucide-react'
import { PageTitle } from '@/components/dashboard/page-title'
import { SheetNavigationButton } from '@/components/dashboard/sheet-navigation-button'
import { ReceiptCreateTrigger } from '@/components/inventory/receipt-create-trigger'
import type { CatalogRole, HistoryRow, StockSummary } from '@/lib/domain/catalog-contract'
import { formatCurrency, formatDateTime, formatQuantity } from '@/lib/domain/format'

export type DashboardChartDay = {
  label: string
  revenue: number
  cost: number
  current: boolean
}

const movementLabels: Record<string, string> = {
  receipt: 'Nhập hàng',
  production_input: 'Dùng làm sản phẩm',
  production_output: 'Hoàn thành sản phẩm',
  sale: 'Bán hàng',
  flexible_use: 'Dùng vật tư linh hoạt',
  waste: 'Ghi nhận hao hụt',
  correction: 'Điều chỉnh kho',
  reversal: 'Đảo giao dịch',
}

export function DashboardOverview({
  displayName,
  role,
  materialCount,
  productCount,
  stockSummary,
  recentHistory,
  salesToday,
  grossToday,
  costToday,
  todayOrderCount,
  chart,
  useDirectLinksForWorkflow = false,
}: {
  displayName: string
  role: CatalogRole
  materialCount: number
  productCount: number
  stockSummary: StockSummary
  recentHistory: HistoryRow[]
  salesToday: number
  grossToday: number
  costToday: number
  todayOrderCount: number
  chart: DashboardChartDay[]
  useDirectLinksForWorkflow?: boolean
}) {
  const firstName = (displayName || (role === 'owner' ? 'Chủ tiệm' : 'Nhân viên')).split(/[\s@]/)[0]
  const maxValue = Math.max(1, ...chart.flatMap((day) => [day.revenue, day.cost]))
  const total7dRevenue = chart.reduce((sum, day) => sum + day.revenue, 0)

  return (
    <div className="grid gap-5">
      <PageTitle
        action={(
          <Link
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold"
            href="/reports"
            style={{ borderColor: 'var(--theme-border)', background: 'var(--theme-surface)' }}
          >
            Mở báo cáo <ArrowRight aria-hidden="true" size={15} />
          </Link>
        )}
        description="Theo dõi kho Hàng hóa & Sản phẩm tách bạch, nhập hàng, làm thành phẩm, đơn bán và kết quả kinh doanh trong ngày."
        eyebrow={`TỔNG QUAN / CHÀO ${firstName.toLocaleUpperCase('vi')}`}
        title={
          <>
            Một ngày dịu dàng <em>cùng hoa.</em>
          </>
        }
      />

      <section aria-label="Quy trình vận hành" className="grid gap-3 md:grid-cols-3">
        {useDirectLinksForWorkflow ? (
          <Link
            className="workflow-card receive-card wb-panel p-4 flex items-center gap-3 transition-transform hover:-translate-y-0.5"
            href="/receipts?modal=create"
          >
            <span className="text-xs font-bold mono-num self-start" style={{ color: 'var(--theme-foreground-muted)' }}>
              01
            </span>
            <span
              className="grid place-items-center w-9 h-9 rounded-xl shrink-0"
              style={{ background: 'var(--surface-material)', color: 'var(--ink-material)' }}
            >
              <PackagePlus aria-hidden="true" size={18} />
            </span>
            <span className="grid gap-0.5 min-w-0">
              <strong className="text-sm font-bold">Nhập hàng</strong>
              <small className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                Nhận hàng hóa mới hoặc có sẵn và cập nhật giá vốn
              </small>
            </span>
            <ArrowRight aria-hidden="true" className="ml-auto shrink-0" size={16} />
          </Link>
        ) : (
          <ReceiptCreateTrigger className="workflow-card receive-card wb-panel p-4 flex items-center gap-3 text-left cursor-pointer transition-transform hover:-translate-y-0.5">
            <span className="text-xs font-bold mono-num self-start" style={{ color: 'var(--theme-foreground-muted)' }}>
              01
            </span>
            <span
              className="grid place-items-center w-9 h-9 rounded-xl shrink-0"
              style={{ background: 'var(--surface-material)', color: 'var(--ink-material)' }}
            >
              <PackagePlus aria-hidden="true" size={18} />
            </span>
            <span className="grid gap-0.5 min-w-0">
              <strong className="text-sm font-bold">Nhập hàng</strong>
              <small className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                Nhận hàng hóa mới hoặc có sẵn và cập nhật giá vốn
              </small>
            </span>
            <ArrowRight aria-hidden="true" className="ml-auto shrink-0" size={16} />
          </ReceiptCreateTrigger>
        )}

        <Link
          className="workflow-card make-card wb-panel p-4 flex items-center gap-3 transition-transform hover:-translate-y-0.5"
          href="/production"
        >
          <span className="text-xs font-bold mono-num self-start" style={{ color: 'var(--theme-foreground-muted)' }}>
            02
          </span>
          <span
            className="grid place-items-center w-9 h-9 rounded-xl shrink-0"
            style={{ background: 'var(--surface-warning)', color: 'var(--ink-warning)' }}
          >
            <Scissors aria-hidden="true" size={18} />
          </span>
          <span className="grid gap-0.5 min-w-0">
            <strong className="text-sm font-bold">Làm sản phẩm</strong>
            <small className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
              Nhập số lượng; nguyên liệu lấy theo lần làm gần nhất hoặc công thức
            </small>
          </span>
          <ArrowRight aria-hidden="true" className="ml-auto shrink-0" size={16} />
        </Link>

        {useDirectLinksForWorkflow ? (
          <Link
            className="workflow-card sell-card wb-panel p-4 flex items-center gap-3 transition-transform hover:-translate-y-0.5"
            href="/sales?modal=create"
          >
            <span className="text-xs font-bold mono-num self-start" style={{ color: 'var(--theme-foreground-muted)' }}>
              03
            </span>
            <span
              className="grid place-items-center w-9 h-9 rounded-xl shrink-0"
              style={{ background: 'var(--surface-product)', color: 'var(--ink-product)' }}
            >
              <ShoppingBag aria-hidden="true" size={18} />
            </span>
            <span className="grid gap-0.5 min-w-0">
              <strong className="text-sm font-bold">Bán sản phẩm</strong>
              <small className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                Chỉ bán sản phẩm mở bán, vật tư gói tính vào giá vốn
              </small>
            </span>
            <ArrowRight aria-hidden="true" className="ml-auto shrink-0" size={16} />
          </Link>
        ) : (
          <SheetNavigationButton
            className="workflow-card sell-card wb-panel p-4 flex items-center gap-3 text-left cursor-pointer transition-transform hover:-translate-y-0.5"
            href="/sales?modal=create"
          >
            <span className="text-xs font-bold mono-num self-start" style={{ color: 'var(--theme-foreground-muted)' }}>
              03
            </span>
            <span
              className="grid place-items-center w-9 h-9 rounded-xl shrink-0"
              style={{ background: 'var(--surface-product)', color: 'var(--ink-product)' }}
            >
              <ShoppingBag aria-hidden="true" size={18} />
            </span>
            <span className="grid gap-0.5 min-w-0">
              <strong className="text-sm font-bold">Bán sản phẩm</strong>
              <small className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                Chỉ bán sản phẩm mở bán, vật tư gói tính vào giá vốn
              </small>
            </span>
            <ArrowRight aria-hidden="true" className="ml-auto shrink-0" size={16} />
          </SheetNavigationButton>
        )}
      </section>

      <section aria-label="Tình hình cửa hàng hôm nay" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <article className="wb-panel p-4 grid gap-1.5">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
            <span>Doanh thu hôm nay</span>
            <Wallet aria-hidden="true" size={16} />
          </div>
          <strong className="text-2xl font-bold mono-num">{formatCurrency(salesToday)}</strong>
          <span className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
            Từ {todayOrderCount} đơn đã hoàn tất
          </span>
        </article>

        <article className="wb-panel p-4 grid gap-1.5">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
            <span>Lãi gộp hôm nay</span>
            <ChartNoAxesCombined aria-hidden="true" size={16} />
          </div>
          <strong className="text-2xl font-bold mono-num">{formatCurrency(grossToday)}</strong>
          <span className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
            Sau {formatCurrency(costToday)} giá vốn hàng bán
          </span>
        </article>

        <article className="wb-panel p-4 grid gap-1.5">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
            <span>Danh mục đang quản lý</span>
            <Boxes aria-hidden="true" size={16} />
          </div>
          <strong className="text-2xl font-bold mono-num">{materialCount + productCount}</strong>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="wb-kind-badge wb-kind-material">{materialCount} hàng hóa</span>
            <span className="wb-kind-badge wb-kind-product">{productCount} sản phẩm</span>
          </div>
        </article>

        <article className="wb-panel p-4 grid gap-1.5">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
            <span>Hàng chạm mức tồn thấp</span>
            <PackagePlus aria-hidden="true" size={16} />
          </div>
          <strong className="text-2xl font-bold mono-num">{stockSummary.lowStockCount}</strong>
          <span className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
            Kiểm tra danh sách cần nhập hoặc làm thêm
          </span>
        </article>
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.45fr_0.95fr]">
        <article className="wb-panel p-5 grid gap-4 content-start">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="wb-eyebrow" style={{ fontSize: 11 }}>
                DOANH THU / 7 NGÀY GẦN NHẤT
              </p>
              <h2 className="text-base font-bold m-0">Nhịp kinh doanh của tiệm</h2>
            </div>
            <div className="flex items-center gap-3 text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
              <span className="inline-flex items-center gap-1.5">
                <i className="w-2.5 h-2.5 rounded-xs inline-block" style={{ background: 'var(--theme-primary)' }} /> Doanh thu
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="w-2.5 h-2.5 rounded-xs inline-block" style={{ background: 'var(--theme-success)' }} /> Giá vốn
              </span>
            </div>
          </div>

          <div
            aria-label="Biểu đồ cột doanh thu và giá vốn bảy ngày gần nhất"
            className="h-44 flex items-end gap-2 pt-3 border-b"
            role="img"
            style={{ borderColor: 'var(--theme-border)' }}
          >
            {chart.map((day) => (
              <div className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 min-w-0" key={day.label}>
                <div className="w-full flex-1 flex items-end justify-center gap-1">
                  <span
                    className="w-3.5 rounded-t"
                    style={{
                      height: `${Math.max(day.revenue ? 8 : 2, (day.revenue / maxValue) * 100)}%`,
                      background: day.current ? 'var(--theme-primary-link)' : 'var(--theme-primary)',
                    }}
                    title={`Doanh thu ${formatCurrency(day.revenue)}`}
                  />
                  <span
                    className="w-3.5 rounded-t"
                    style={{
                      height: `${Math.max(day.cost ? 8 : 2, (day.cost / maxValue) * 100)}%`,
                      background: 'var(--theme-success)',
                    }}
                    title={`Giá vốn ${formatCurrency(day.cost)}`}
                  />
                </div>
                <small className="text-xs pb-1.5 capitalize" style={{ color: 'var(--theme-foreground-muted)' }}>
                  {day.label}
                </small>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between text-xs">
            <span style={{ color: 'var(--theme-foreground-muted)' }}>7 ngày gần nhất</span>
            <strong className="mono-num">Tổng doanh thu {formatCurrency(total7dRevenue)}</strong>
          </div>
        </article>

        <article className="wb-panel p-5 grid gap-3 content-start">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="wb-eyebrow" style={{ fontSize: 11 }}>
                CẦN CHÚ Ý
              </p>
              <h2 className="text-base font-bold m-0">
                Sắp hết hàng <span className="wb-kind-badge wb-kind-warning mono-num">{stockSummary.lowStockCount}</span>
              </h2>
            </div>
            <Link className="text-xs font-semibold underline" href="/inventory?filter=low" style={{ color: 'var(--theme-primary-link)' }}>
              Mở kho →
            </Link>
          </div>

          {stockSummary.lowItems.length ? (
            <div className="grid divide-y" style={{ borderColor: 'var(--theme-border)' }}>
              {stockSummary.lowItems.slice(0, 6).map((item) => (
                <div className="flex items-center justify-between gap-2 py-2.5" key={item.id}>
                  <div className="min-w-0 grid gap-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`wb-kind-badge ${item.kind === 'material' ? 'wb-kind-material' : 'wb-kind-product'}`}>
                        {item.kind === 'material' ? 'Hàng hóa' : 'Sản phẩm'}
                      </span>
                      <strong className="text-xs truncate">{item.name}</strong>
                    </div>
                    <small className="text-xs mono-num" style={{ color: 'var(--theme-foreground-muted)' }}>
                      Còn {formatQuantity(item.quantity)} / {formatQuantity(item.low_stock_threshold)} {item.unit}
                    </small>
                  </div>
                  <Link
                    className="text-xs font-semibold underline shrink-0"
                    href={item.kind === 'material' ? `/goods?modal=receive&product=${item.id}` : `/production?modal=add&product=${item.id}`}
                    style={{ color: 'var(--theme-primary-link)' }}
                  >
                    {item.kind === 'material' ? 'Nhập thêm' : 'Làm thêm'}
                  </Link>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm m-0" style={{ color: 'var(--theme-foreground-muted)' }}>
              Chưa có mặt hàng nào chạm ngưỡng tồn thấp.
            </p>
          )}
        </article>
      </section>

      <section className="wb-panel p-5 grid gap-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="wb-eyebrow" style={{ fontSize: 11 }}>
              NHẬT KÝ GẦN ĐÂY
            </p>
            <h2 className="text-base font-bold m-0">Hoạt động trong ngày</h2>
          </div>
          <Link className="text-xs font-semibold underline" href="/inventory/history" style={{ color: 'var(--theme-primary-link)' }}>
            Xem lịch sử →
          </Link>
        </div>
        {recentHistory.length ? (
          <ul className="grid divide-y m-0 p-0 list-none" style={{ borderColor: 'var(--theme-border)' }}>
            {recentHistory.map((movement) => (
              <li className="py-2.5 flex items-center justify-between gap-3 flex-wrap" key={movement.id}>
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="grid place-items-center w-8 h-8 rounded-lg shrink-0"
                    style={{ background: 'var(--theme-primary-soft)', color: 'var(--theme-primary-link)' }}
                  >
                    <Sparkles aria-hidden="true" size={14} />
                  </span>
                  <div className="min-w-0 grid gap-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`wb-kind-badge ${
                          movement.kind === 'material'
                            ? 'wb-kind-material'
                            : movement.kind === 'product'
                              ? 'wb-kind-product'
                              : 'wb-kind-warning'
                        }`}
                      >
                        {movement.kind === 'material' ? 'Hàng hóa' : movement.kind === 'product' ? 'Sản phẩm' : 'Lịch sử'}
                      </span>
                      <strong className="text-xs">{movementLabels[movement.movement_type] ?? movement.movement_type}</strong>
                    </div>
                    <small className="text-xs truncate" style={{ color: 'var(--theme-foreground-muted)' }}>
                      {movement.item_name_snapshot ?? 'Mặt hàng'} · {movement.quantity_delta > 0 ? '+' : '−'}
                      {formatQuantity(Math.abs(movement.quantity_delta))} {movement.item_unit_snapshot ?? ''}
                      {movement.reason ? ` · ${movement.reason}` : ''}
                    </small>
                  </div>
                </div>
                <time className="text-xs mono-num" dateTime={movement.created_at} style={{ color: 'var(--theme-foreground-muted)' }}>
                  {formatDateTime(movement.created_at)}
                </time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm m-0" style={{ color: 'var(--theme-foreground-muted)' }}>
            Các giao dịch nhập, làm và bán sẽ hiện ở đây.
          </p>
        )}
      </section>
    </div>
  )
}
