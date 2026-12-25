'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { CirclePlus } from 'lucide-react'
import { PageSheet } from '@/components/dashboard/page-sheet'
import { PageTitle } from '@/components/dashboard/page-title'
import type { MediaFilesUploader } from '@/components/media/catalog-image-field'
import { RECEIPT_SHEET_OPEN_EVENT } from '@/components/inventory/receipt-create-trigger'
import { ReceiptEntryForm } from '@/components/inventory/receipt-entry-form'
import { ReceiptsLedgerView, type DatePreset } from '@/components/inventory/receipts-ledger-view'
import { Button } from '@/components/ui/button'
import { shortReferenceId } from '@/lib/client/catalog-errors'
import { clearModalQueryParams } from '@/lib/client/modal-query'
import { invalidateStockData } from '@/lib/queries/policy'
import type {
  CatalogActions,
  CatalogRole,
  MaterialRow,
  ProductRow,
  ReceiptActionState,
  ReceiptOptions,
  ReceiptsResult,
  ReceiptSuccess,
  UUID,
} from '@/lib/domain/catalog-contract'

type ReceiptModal = 'create' | null

export function ReceiptsCatalogWorkspace({
  initialReceipts,
  materials,
  products = [],
  role,
  initialNowIso,
  initialDatePreset,
  hasError = false,
  initialModal,
  initialProductId,
  initialReceiptId,
  initialReceiptQuery,
  initialReceiptState,
  receiveGoodsAction,
  loadReceiptsAction,
  onDiscardMediaImage,
  onUploadMediaFiles,
  disableRouterRefresh = false,
  userId,
}: {
  initialReceipts: ReceiptsResult
  materials: MaterialRow[]
  products?: ProductRow[]
  role: CatalogRole
  initialNowIso: string
  initialDatePreset?: DatePreset
  hasError?: boolean
  initialModal?: string
  initialProductId?: string
  initialReceiptId?: string
  initialReceiptQuery?: Pick<ReceiptOptions, 'from' | 'to'>
  initialReceiptState?: ReceiptActionState
  receiveGoodsAction: CatalogActions['receiveGoods']
  loadReceiptsAction?: (options: ReceiptOptions) => Promise<ReceiptsResult>
  onDiscardMediaImage?: (imageKey: string) => Promise<boolean>
  onUploadMediaFiles?: MediaFilesUploader
  disableRouterRefresh?: boolean
  userId: string
}) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const searchParams = useSearchParams()
  const [modal, setModal] = useState<ReceiptModal>(() => (initialModal === 'create' ? 'create' : null))
  const [sessionNonce, setSessionNonce] = useState(0)
  const [deepLinkMaterialId, setDeepLinkMaterialId] = useState<UUID | undefined>(initialProductId)
  const [selectedReceiptId, setSelectedReceiptId] = useState<string | null>(
    initialReceiptId ?? initialReceipts.rows[0]?.id ?? null,
  )
  const urlSearch = searchParams.toString()
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch)

  if (prevUrlSearch !== urlSearch) {
    setPrevUrlSearch(urlSearch)
    const nextModal = searchParams.get('modal')
    const nextReceipt = searchParams.get('receipt')
    if (nextReceipt) setSelectedReceiptId(nextReceipt)
    if (nextModal === 'create') {
      setDeepLinkMaterialId(searchParams.get('product') ?? undefined)
      setSessionNonce((n) => n + 1)
      setModal('create')
    } else {
      setModal(null)
    }
  }
  const [receiptsOverride, setReceiptsOverride] = useState<{
    source: ReceiptsResult
    data: ReceiptsResult
  } | null>(null)
  const receiptsResult =
    receiptsOverride && receiptsOverride.source === initialReceipts
      ? receiptsOverride.data
      : initialReceipts
  const [loadingMore, setLoadingMore] = useState(false)
  const [queryError, setQueryError] = useState<string | null>(null)
  const [statusBanner, setStatusBanner] = useState<string | null>(null)

  const openCreate = useCallback((materialId?: UUID) => {
    setDeepLinkMaterialId(materialId)
    setSessionNonce((n) => n + 1)
    setModal('create')
  }, [])

  useEffect(() => {
    const onGlobalOpen = () => openCreate(undefined)
    window.addEventListener(RECEIPT_SHEET_OPEN_EVENT, onGlobalOpen)
    return () => window.removeEventListener(RECEIPT_SHEET_OPEN_EVENT, onGlobalOpen)
  }, [openCreate])

  function closeCreate() {
    clearModalQueryParams()
    setModal(null)
    setDeepLinkMaterialId(undefined)
  }

  async function handleFetchReceipts(options: ReceiptOptions, append: boolean) {
    if (!loadReceiptsAction) return
    setLoadingMore(true)
    setQueryError(null)
    try {
      const next = await loadReceiptsAction(options)
      const base =
        receiptsOverride && receiptsOverride.source === initialReceipts
          ? receiptsOverride.data
          : initialReceipts
      setReceiptsOverride({
        source: initialReceipts,
        data: append
          ? {
              rows: [...base.rows, ...next.rows],
              nextCursor: next.nextCursor,
              totals: next.totals,
            }
          : next,
      })
    } catch {
      setQueryError('Không tải được danh sách phiếu nhập theo bộ lọc đã chọn.')
    } finally {
      setLoadingMore(false)
    }
  }

  async function handleSuccess(result: ReceiptSuccess) {
    void invalidateStockData(queryClient, userId, role)
    closeCreate()
    setSelectedReceiptId(result.receipt_id)
    setStatusBanner(
      `Đã ghi nhận phiếu #${shortReferenceId(result.receipt_id)}${result.replayed ? ' (phát lại cùng mã phiếu)' : ''}.`,
    )
    if (disableRouterRefresh) return
    if (!loadReceiptsAction || !initialReceiptQuery) {
      router.refresh()
      return
    }
    try {
      const refreshed = await loadReceiptsAction(initialReceiptQuery)
      setReceiptsOverride({ source: initialReceipts, data: refreshed })
    } catch {
      setQueryError('Phiếu đã được ghi nhận nhưng chưa tải lại được danh sách.')
    }
  }

  return (
    <div className="grid gap-4">
      <PageTitle
        action={(
          <Button onClick={() => openCreate(undefined)} type="button">
            <CirclePlus aria-hidden="true" size={16} /> Tạo phiếu nhập
          </Button>
        )}
        description="Ghi số lượng thực nhận cho hàng hóa, lưu đơn vị mua và cập nhật giá vốn bình quân theo đơn vị kho."
        eyebrow="NHẬP HÀNG · SỔ PHIẾU NHẬP"
        title="Phiếu nhập hàng"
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

      {hasError || queryError ? (
        <div className="wb-alert wb-alert-error" role="alert">
          <span>{queryError ?? 'Không đọc được sổ phiếu nhập. Kiểm tra kết nối cơ sở dữ liệu rồi thử lại.'}</span>
        </div>
      ) : null}

      <ReceiptsLedgerView
        initialDatePreset={initialDatePreset}
        initialNowIso={initialNowIso}
        loadingMore={loadingMore}
        onCreateReceipt={() => openCreate(undefined)}
        onFetchReceipts={loadReceiptsAction ? handleFetchReceipts : undefined}
        onSelectReceipt={setSelectedReceiptId}
        result={receiptsResult}
        selectedId={selectedReceiptId}
      />

      <PageSheet
        className="wb-sheet wb-sheet-receipt"
        closeHref="/receipts"
        description="Chọn hàng hóa có sẵn hoặc tạo mới ngay trên từng dòng nhập."
        eyebrow="NHẬP HÀNG · PHIẾU MỚI"
        onClose={closeCreate}
        open={modal === 'create'}
        title="Tạo phiếu nhập"
      >
        <ReceiptEntryForm
          canReportDamage={role === 'owner'}
          initialMaterialId={deepLinkMaterialId}
          initialReceiptState={initialReceiptState}
          key={`receipts-rx-${sessionNonce}-${deepLinkMaterialId ?? 'generic'}`}
          materials={materials}
          onCancel={closeCreate}
          onDiscardMediaImage={onDiscardMediaImage}
          onSuccess={handleSuccess}
          onUploadMediaFiles={onUploadMediaFiles}
          products={products}
          receiveGoodsAction={receiveGoodsAction}
          returnTo="/receipts"
        />
      </PageSheet>
    </div>
  )
}
