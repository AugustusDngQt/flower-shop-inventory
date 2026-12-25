'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ArrowLeft, ExternalLink, History } from 'lucide-react'
import { PageTitle } from '@/components/dashboard/page-title'
import { Button } from '@/components/ui/button'
import { shortReferenceId } from '@/lib/client/catalog-errors'
import type { HistoryOptions, HistoryResult, HistoryRow, UUID } from '@/lib/domain/catalog-contract'
import { formatCurrency, formatDateTime, formatQuantity } from '@/lib/domain/format'

const movementLabels: Record<string, string> = {
  receipt: 'Nhập hàng',
  production_input: 'Nguyên liệu làm hàng',
  production_output: 'Thành phẩm làm ra',
  sale: 'Bán hàng',
  flexible_use: 'Dùng phụ kiện, vật tư',
  waste: 'Hao hụt khi nhận',
  correction: 'Điều chỉnh tồn',
  reversal: 'Đảo giao dịch',
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function resolveSourceLink(row: HistoryRow): { href: string; label: string } | null {
  if (!row.source_type && !row.source_reference) return null
  const customLabel = row.source_reference && !UUID_RE.test(row.source_reference) ? row.source_reference : null
  const shortId = row.source_id ? shortReferenceId(row.source_id) : null
  switch (row.source_type) {
    case 'purchase_receipt':
    case 'receipt':
      return {
        href: row.source_id ? `/receipts?receipt=${row.source_id}` : '/receipts',
        label: customLabel || (shortId ? `PN-${shortId}` : 'Phiếu nhập'),
      }
    case 'production_run':
      return {
        href: '/production',
        label: customLabel || (shortId ? `SX-${shortId}` : 'Làm sản phẩm'),
      }
    case 'sale':
      return {
        href: '/sales',
        label: customLabel || (shortId ? `ĐH-${shortId}` : 'Đơn bán'),
      }
    case 'stock_adjustment':
    case 'adjustment':
      return {
        href: '/inventory',
        label: customLabel || (shortId ? `KK-${shortId}` : 'Kiểm kho'),
      }
    case 'manual_supply_use':
    case 'manual_use':
      return {
        href: '/inventory',
        label: customLabel || (shortId ? `VT-${shortId}` : 'Dùng vật tư'),
      }
    default:
      return {
        href: '/inventory/history',
        label: customLabel || (shortId ? `#${shortId}` : row.source_type ?? 'Nguồn'),
      }
  }
}

export function StockHistoryWorkspace({
  initialHistory,
  filteredItemId,
  filteredItemLabel,
  hasError = false,
  loadHistoryAction,
}: {
  initialHistory: HistoryResult
  filteredItemId?: UUID
  filteredItemLabel?: string | null
  hasError?: boolean
  loadHistoryAction?: (options: HistoryOptions) => Promise<HistoryResult>
}) {
  const [historyOverride, setHistoryOverride] = useState<{
    source: HistoryResult
    data: HistoryResult
  } | null>(null)
  const history =
    historyOverride && historyOverride.source === initialHistory
      ? historyOverride.data
      : initialHistory
  const [loadingMore, setLoadingMore] = useState(false)

  async function handleLoadMore() {
    if (!loadHistoryAction || !history.nextCursor) return
    setLoadingMore(true)
    try {
      const next = await loadHistoryAction({ item_id: filteredItemId, cursor: history.nextCursor })
      setHistoryOverride({
        source: initialHistory,
        data: {
          rows: [...history.rows, ...next.rows],
          nextCursor: next.nextCursor,
        },
      })
    } finally {
      setLoadingMore(false)
    }
  }

  return (
    <div className="grid gap-4">
      <PageTitle
        action={(
          <div className="wb-head-actions">
            {filteredItemId ? (
              <Button asChild variant="outline">
                <Link href="/inventory/history">Xem tất cả mặt hàng</Link>
              </Button>
            ) : null}
            <Button asChild variant="outline">
              <Link href="/inventory">
                <ArrowLeft aria-hidden="true" size={15} /> Quay lại kho
              </Link>
            </Button>
          </div>
        )}
        description={
          filteredItemLabel
            ? `Nhật ký biến động kho cho "${filteredItemLabel}". Mỗi dòng liên kết trực tiếp về chứng từ nguồn.`
            : 'Mỗi dòng ghi rõ phân loại Hàng hóa/Sản phẩm, thay đổi tồn, giá vốn snapshot và liên kết về nguồn phát sinh.'
        }
        eyebrow="SỔ KHO · NHẬT KÝ BIẾN ĐỘNG"
        title="Lịch sử biến động kho"
      />

      {hasError ? (
        <div className="wb-alert wb-alert-error" role="alert">
          <span>Không tải được lịch sử kho. Kiểm tra migration Supabase.</span>
        </div>
      ) : null}

      <section className="wb-panel overflow-hidden">
        <div className="p-4 flex items-center justify-between gap-2 border-b" style={{ borderColor: 'var(--theme-border)' }}>
          <div className="text-sm">
            <strong>{history.rows.length} giao dịch</strong>{' '}
            <span style={{ color: 'var(--theme-foreground-muted)' }}>· Sổ cái biến động không thể sửa xóa</span>
          </div>
          <History aria-hidden="true" size={18} style={{ color: 'var(--theme-foreground-muted)' }} />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr
                className="text-xs uppercase"
                style={{ background: 'var(--theme-surface-muted)', color: 'var(--theme-foreground-muted)' }}
              >
                <th className="p-3">Thời gian</th>
                <th className="p-3">Mặt hàng &amp; Phân loại</th>
                <th className="p-3">Loại giao dịch</th>
                <th className="p-3 text-right">Thay đổi &amp; Tồn sau</th>
                <th className="p-3 text-right">Giá vốn/đv</th>
                <th className="p-3">Nguồn chứng từ</th>
                <th className="p-3">Người thao tác &amp; Lý do</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--theme-border)' }}>
              {history.rows.length ? (
                history.rows.map((mv) => {
                  const source = resolveSourceLink(mv)
                  const unit = mv.item_unit_snapshot ?? ''
                  return (
                    <tr key={mv.id}>
                      <td className="p-3 text-xs whitespace-nowrap mono-num">{formatDateTime(mv.created_at)}</td>
                      <td className="p-3">
                        <strong className="block">{mv.item_name_snapshot ?? 'Mặt hàng lịch sử'}</strong>
                        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                          <span
                            className={`wb-kind-badge ${
                              mv.kind === 'material'
                                ? 'wb-kind-material'
                                : mv.kind === 'product'
                                  ? 'wb-kind-product'
                                  : 'wb-kind-warning'
                            }`}
                          >
                            {mv.kind === 'material' ? 'Hàng hóa' : mv.kind === 'product' ? 'Sản phẩm' : 'Lịch sử cũ'}
                          </span>
                          {unit ? (
                            <span className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                              {unit}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="p-3 text-xs">{movementLabels[mv.movement_type] ?? mv.movement_type}</td>
                      <td className="p-3 text-right mono-num whitespace-nowrap">
                        <strong
                          style={{
                            color: mv.quantity_delta > 0 ? 'var(--ink-material)' : 'var(--theme-danger-foreground)',
                          }}
                        >
                          {mv.quantity_delta > 0 ? '+' : '−'}
                          {formatQuantity(Math.abs(mv.quantity_delta))} {unit}
                        </strong>
                        {mv.quantity_after !== null ? (
                          <span className="block text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                            Còn {formatQuantity(mv.quantity_after)} {unit}
                          </span>
                        ) : null}
                      </td>
                      <td className="p-3 text-right mono-num whitespace-nowrap">
                        {mv.cost_per_unit_snapshot !== null ? formatCurrency(mv.cost_per_unit_snapshot) : '—'}
                      </td>
                      <td className="p-3 text-xs whitespace-nowrap">
                        {source ? (
                          <Link
                            className="inline-flex items-center gap-1 font-semibold underline"
                            href={source.href}
                            style={{ color: 'var(--theme-primary-link)' }}
                          >
                            {source.label} <ExternalLink aria-hidden="true" size={12} />
                          </Link>
                        ) : (
                          <span style={{ color: 'var(--theme-foreground-muted)' }}>—</span>
                        )}
                      </td>
                      <td className="p-3 text-xs">
                        <strong className="block">{mv.actor_name}</strong>
                        <span style={{ color: 'var(--theme-foreground-muted)' }}>{mv.reason || '—'}</span>
                      </td>
                    </tr>
                  )
                })
              ) : (
                <tr>
                  <td className="p-8 text-center text-sm" colSpan={7} style={{ color: 'var(--theme-foreground-muted)' }}>
                    Chưa có biến động kho nào.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {history.nextCursor && loadHistoryAction ? (
          <div className="p-4 flex justify-center border-t" style={{ borderColor: 'var(--theme-border)' }}>
            <Button disabled={loadingMore} onClick={handleLoadMore} type="button" variant="outline">
              {loadingMore ? 'Đang tải thêm…' : 'Tải thêm lịch sử'}
            </Button>
          </div>
        ) : null}
      </section>
    </div>
  )
}
