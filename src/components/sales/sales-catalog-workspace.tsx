'use client'

import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { CirclePlus, Scissors, ShoppingBag } from 'lucide-react'
import { PageSheet } from '@/components/dashboard/page-sheet'
import { PageTitle } from '@/components/dashboard/page-title'
import { MadeOrderSaleForm } from '@/components/sales/made-order-sale-form'
import { StockSaleForm } from '@/components/sales/stock-sale-form'
import { Button } from '@/components/ui/button'
import { shortReferenceId } from '@/lib/client/catalog-errors'
import { clearModalQueryParams } from '@/lib/client/modal-query'
import type {
  CatalogActions,
  MaterialRow,
  ProductRow,
  ProductionDefaults,
  SalesOptions,
  SalesResult,
  UUID,
} from '@/lib/domain/catalog-contract'
import { formatCurrency, formatDateTime, formatQuantity } from '@/lib/domain/format'
import { invalidateStockData } from '@/lib/queries/policy'

type SaleModal = 'create' | 'made' | null

function parseModal(value?: string): SaleModal {
  return value === 'create' || value === 'made' ? value : null
}

export function SalesCatalogWorkspace({
  initialSales,
  products,
  materials,
  productionDefaults,
  hasError = false,
  initialModal,
  completeSaleAction,
  makeAndSellProductAction,
  loadSalesAction,
  userId,
  role,
  disableRouterRefresh = false,
}: {
  initialSales: SalesResult
  products: ProductRow[]
  materials: MaterialRow[]
  productionDefaults: ProductionDefaults
  hasError?: boolean
  initialModal?: string
  completeSaleAction: CatalogActions['completeSale']
  makeAndSellProductAction: CatalogActions['makeAndSellProduct']
  loadSalesAction?: (options: SalesOptions) => Promise<SalesResult>
  userId: string
  role: 'owner' | 'employee'
  disableRouterRefresh?: boolean
}) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const searchParams = useSearchParams()
  const [modal, setModal] = useState<SaleModal>(() => parseModal(initialModal))
  const [sessionNonce, setSessionNonce] = useState(0)
  const urlSearch = searchParams.toString()
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch)

  if (prevUrlSearch !== urlSearch) {
    setPrevUrlSearch(urlSearch)
    const nextModal = parseModal(searchParams.get('modal') ?? undefined)
    if (nextModal) {
      setSessionNonce((n) => n + 1)
      setModal(nextModal)
    } else {
      setModal(null)
    }
  }
  const [salesOverride, setSalesOverride] = useState<{
    source: SalesResult
    data: SalesResult
  } | null>(null)
  const salesResult =
    salesOverride && salesOverride.source === initialSales
      ? salesOverride.data
      : initialSales
  const [loadingMore, setLoadingMore] = useState(false)
  const [statusBanner, setStatusBanner] = useState<string | null>(null)

  function openModal(nextModal: Exclude<SaleModal, null>) {
    setSessionNonce((n) => n + 1)
    setModal(nextModal)
  }

  function closeModal() {
    clearModalQueryParams()
    setModal(null)
  }

  async function handleLoadMore() {
    if (!loadSalesAction || !salesResult.nextCursor) return
    setLoadingMore(true)
    try {
      const next = await loadSalesAction({ cursor: salesResult.nextCursor })
      setSalesOverride({
        source: initialSales,
        data: {
          rows: [...salesResult.rows, ...next.rows],
          nextCursor: next.nextCursor,
        },
      })
    } finally {
      setLoadingMore(false)
    }
  }

  async function handleSuccess(saleId: UUID, kindLabel: string) {
    void invalidateStockData(queryClient, userId, role)
    closeModal()
    setStatusBanner(`Đã hoàn tất ${kindLabel} #${shortReferenceId(saleId)}.`)
    if (disableRouterRefresh) return
    if (!loadSalesAction) {
      router.refresh()
      return
    }
    try {
      const refreshed = await loadSalesAction({})
      setSalesOverride({ source: initialSales, data: refreshed })
    } catch {
      router.refresh()
    }
  }

  return (
    <div className="grid gap-4">
      <PageTitle
        action={(
          <div className="wb-head-actions">
            <Button onClick={() => openModal('made')} type="button" variant="info">
              <Scissors aria-hidden="true" size={15} /> Làm theo đơn
            </Button>
            <Button onClick={() => openModal('create')} type="button">
              <CirclePlus aria-hidden="true" size={15} /> Tạo đơn bán
            </Button>
          </div>
        )}
        description="Chỉ các Sản phẩm mở bán mới xuất hiện ở dòng doanh thu. Vật tư gói kèm chỉ hạch toán giá vốn."
        eyebrow="QUẦY HOA · BÁN HÀNG"
        title="Bán hàng"
      />

      {statusBanner ? (
        <div className="wb-alert wb-alert-success" role="status">
          <span>{statusBanner}</span>
          <button
            onClick={() => setStatusBanner(null)}
            style={{ border: 0, background: 'transparent', fontWeight: 700, cursor: 'pointer' }}
            type="button"
          >
            Đóng
          </button>
        </div>
      ) : null}

      {hasError ? (
        <div className="wb-alert wb-alert-error" role="alert">
          <span>Không đọc được lịch sử đơn bán hàng.</span>
        </div>
      ) : null}

      <section className="wb-panel p-4 grid gap-3">
        <div className="flex items-center justify-between gap-2 pb-2 border-b" style={{ borderColor: 'var(--theme-border)' }}>
          <div className="text-sm">
            <strong>{salesResult.rows.length} đơn bán</strong>{' '}
            <span style={{ color: 'var(--theme-foreground-muted)' }}>· Đã ghi nhận doanh thu và giá vốn snapshot</span>
          </div>
          <ShoppingBag aria-hidden="true" size={18} style={{ color: 'var(--theme-foreground-muted)' }} />
        </div>

        {salesResult.rows.length ? (
          <div className="grid gap-3">
            {salesResult.rows.map((sale) => (
              <article
                className="p-4 rounded-xl border grid gap-3"
                key={sale.id}
                style={{ borderColor: 'var(--theme-border)', background: 'var(--theme-surface-muted)' }}
              >
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <strong className="mono-num text-sm">ĐH-{shortReferenceId(sale.id)}</strong>
                      <span className="wb-kind-badge wb-kind-material">Đã hoàn tất</span>
                    </div>
                    <span className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                      {formatDateTime(sale.sold_at)} · Người bán: {sale.creatorName}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-xs block" style={{ color: 'var(--theme-foreground-muted)' }}>
                      Doanh thu
                    </span>
                    <strong className="text-lg font-bold mono-num" style={{ color: 'var(--theme-primary-link)' }}>
                      {sale.total_amount !== null ? formatCurrency(sale.total_amount) : '—'}
                    </strong>
                  </div>
                </div>

                <div className="grid gap-1.5 p-3 rounded-lg border bg-white" style={{ borderColor: 'var(--theme-border)' }}>
                  {sale.lines.map((line) => (
                    <div className="flex items-center justify-between gap-2 text-xs py-1 border-b last:border-b-0" key={line.line_id} style={{ borderColor: 'var(--theme-border)' }}>
                      <div>
                        <strong className="text-sm">{line.product_name_snapshot ?? 'Mặt hàng lịch sử'}</strong>
                        <span className="block mono-num" style={{ color: 'var(--theme-foreground-muted)' }}>
                          {line.quantity !== null ? formatQuantity(line.quantity) : '—'} {line.product_unit_snapshot ?? ''} ×{' '}
                          {line.unit_price !== null ? formatCurrency(line.unit_price) : '—'}
                          {line.allocated_discount ? ` · Giảm ${formatCurrency(line.allocated_discount)}` : ''}
                        </span>
                      </div>
                      <div className="text-right mono-num">
                        <strong className="block">{line.revenue !== null ? formatCurrency(line.revenue) : '—'}</strong>
                        <span style={{ color: 'var(--theme-foreground-muted)' }}>
                          Vốn/đv {line.unit_cost_snapshot !== null ? formatCurrency(line.unit_cost_snapshot) : '—'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between text-xs flex-wrap gap-2">
                  <span style={{ color: 'var(--theme-foreground-muted)' }}>
                    Tổng giá vốn (gồm vật tư gắn đơn):{' '}
                    <strong className="mono-num">
                      {sale.total_cost !== null ? formatCurrency(sale.total_cost) : '—'}
                    </strong>
                  </span>
                  <strong>
                    Lãi gộp:{' '}
                    <span className="mono-num" style={{ color: 'var(--ink-material)' }}>
                      {sale.gross_profit !== null ? formatCurrency(sale.gross_profit) : '—'}
                    </span>
                  </strong>
                </div>

                {sale.note ? (
                  <p className="text-xs m-0" style={{ color: 'var(--theme-foreground-muted)' }}>
                    Ghi chú: {sale.note}
                  </p>
                ) : null}
              </article>
            ))}
          </div>
        ) : (
          <p className="text-sm m-0 py-6 text-center" style={{ color: 'var(--theme-foreground-muted)' }}>
            Chưa có đơn bán nào. Tạo đơn bán sản phẩm đầu tiên tại quầy.
          </p>
        )}

        {salesResult.nextCursor && loadSalesAction ? (
          <div className="flex justify-center pt-2">
            <Button disabled={loadingMore} onClick={handleLoadMore} type="button" variant="outline">
              {loadingMore ? 'Đang tải thêm…' : 'Tải thêm đơn bán'}
            </Button>
          </div>
        ) : null}
      </section>

      <PageSheet
        className="wb-sheet"
        closeHref="/sales"
        description="Chọn sản phẩm mở bán để tính doanh thu; vật tư gói kèm chỉ hạch toán giá vốn."
        eyebrow="QUẦY HOA · ĐƠN BÁN CÓ SẴN"
        onClose={closeModal}
        open={modal === 'create'}
        title="Tạo đơn bán"
      >
        <StockSaleForm
          completeSaleAction={completeSaleAction}
          key={`sale-stock-${sessionNonce}`}
          materials={materials}
          onCancel={closeModal}
          onSuccess={(id) => handleSuccess(id, 'đơn bán')}
          products={products}
        />
      </PageSheet>

      <PageSheet
        className="wb-sheet"
        closeHref="/sales"
        description="Làm sản phẩm từ nguyên liệu và hoàn tất bán trong cùng một giao dịch nguyên tử."
        eyebrow="QUẦY HOA · LÀM VÀ BÁN"
        onClose={closeModal}
        open={modal === 'made'}
        title="Làm và bán theo đơn"
      >
        <MadeOrderSaleForm
          key={`sale-made-${sessionNonce}`}
          makeAndSellProductAction={makeAndSellProductAction}
          materials={materials}
          onCancel={closeModal}
          onSuccess={(id) => handleSuccess(id, 'đơn làm & bán')}
          productionDefaults={productionDefaults}
          products={products}
        />
      </PageSheet>
    </div>
  )
}
