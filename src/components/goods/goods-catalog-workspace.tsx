'use client'

import Link from 'next/link'
import { useActionState, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { AlertCircle, CirclePlus, History, PackagePlus, Pencil, Plus, Trash2 } from 'lucide-react'
import { PageSheet } from '@/components/dashboard/page-sheet'
import { PageTitle } from '@/components/dashboard/page-title'
import { GoodsCatalogBoard } from '@/components/goods/goods-catalog-board'
import { MaterialEditorForm } from '@/components/goods/material-editor-form'
import type { MediaFilesUploader } from '@/components/media/catalog-image-field'
import { ReceiptEntryForm } from '@/components/inventory/receipt-entry-form'
import { StockImageEditorForm } from '@/components/inventory/stock-image-editor-form'
import { FlexibleQuantityForm } from '@/components/goods/flexible-quantity-form'
import { Button } from '@/components/ui/button'
import { formatCatalogError, shortReferenceId } from '@/lib/client/catalog-errors'
import { clearModalQueryParams } from '@/lib/client/modal-query'
import type {
  CatalogActions,
  CatalogRole,
  HistoryRow,
  MaterialRow,
  MutationResult,
  ProductRow,
  ReceiptActionState,
  ReceiptSuccess,
  UUID,
} from '@/lib/domain/catalog-contract'
import { formatCurrency, formatDateTime, formatQuantity } from '@/lib/domain/format'

type GoodsModal = 'receive' | 'create' | 'edit' | 'images' | 'archive' | 'quantity' | null

function parseModal(value?: string): GoodsModal {
  if (value === 'receive' || value === 'create' || value === 'edit' || value === 'images' || value === 'archive' || value === 'quantity') {
    return value
  }
  return null
}

export function GoodsCatalogWorkspace({
  materials,
  products = [],
  imageUrlsByPath,
  role,
  hasError = false,
  initialModal,
  initialId,
  initialProductId,
  initialReceiptState,
  receiveGoodsAction,
  saveMaterialAction,
  saveProductImagesAction,
  setInventoryItemActiveAction,
  setFlexibleMaterialQuantityAction,
  loadMaterialHistory,
  initialHistoryByMaterial = {},
  onDiscardMediaImage,
  onUploadMediaFiles,
  disableRouterRefresh = false,
  onDataChanged,
}: {
  materials: MaterialRow[]
  products?: ProductRow[]
  imageUrlsByPath: Record<string, string>
  role: CatalogRole
  hasError?: boolean
  initialModal?: string
  initialId?: string
  initialProductId?: string
  initialReceiptState?: ReceiptActionState
  receiveGoodsAction: CatalogActions['receiveGoods']
  saveMaterialAction: CatalogActions['saveMaterial']
  saveProductImagesAction: CatalogActions['saveProductImages']
  setInventoryItemActiveAction: CatalogActions['setInventoryItemActive']
  setFlexibleMaterialQuantityAction: CatalogActions['setFlexibleMaterialQuantity']
  loadMaterialHistory?: (materialId: UUID) => Promise<HistoryRow[]>
  initialHistoryByMaterial?: Record<UUID, HistoryRow[]>
  onDiscardMediaImage?: (imageKey: string) => Promise<boolean>
  onUploadMediaFiles?: MediaFilesUploader
  disableRouterRefresh?: boolean
  onDataChanged?: () => void
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const isOwner = role === 'owner'
  const [modal, setModal] = useState<GoodsModal>(() => parseModal(initialModal))
  const [sessionNonce, setSessionNonce] = useState(0)
  const [activeId, setActiveId] = useState<string | undefined>(initialId)
  const [receiveMaterialId, setReceiveMaterialId] = useState<string | undefined>(initialProductId)
  const [detailId, setDetailId] = useState<UUID | null>(null)
  const [statusBanner, setStatusBanner] = useState<string | null>(null)
  const urlSearch = searchParams.toString()
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch)

  if (prevUrlSearch !== urlSearch) {
    setPrevUrlSearch(urlSearch)
    const nextModal = parseModal(searchParams.get('modal') ?? undefined)
    if (nextModal) {
      setActiveId(searchParams.get('id') ?? undefined)
      setReceiveMaterialId(searchParams.get('product') ?? undefined)
      setSessionNonce((n) => n + 1)
      setModal(nextModal)
    } else {
      setModal(null)
    }
  }

  const [historyCache, setHistoryCache] = useState<Record<UUID, HistoryRow[]>>(initialHistoryByMaterial)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)

  function refreshHost() {
    onDataChanged?.()
    if (!disableRouterRefresh) router.refresh()
  }

  function openReceive(materialId?: UUID) {
    setReceiveMaterialId(materialId)
    setActiveId(undefined)
    setSessionNonce((n) => n + 1)
    setModal('receive')
  }

  function openModal(nextModal: Exclude<GoodsModal, null | 'receive'>, id?: UUID) {
    setActiveId(id)
    setReceiveMaterialId(undefined)
    setSessionNonce((n) => n + 1)
    setModal(nextModal)
  }

  function closeModal() {
    clearModalQueryParams()
    setModal(null)
    setActiveId(undefined)
    setReceiveMaterialId(undefined)
  }

  function openDetail(materialId: UUID) {
    setDetailId(materialId)
    setHistoryError(null)
    if (!historyCache[materialId] && loadMaterialHistory) {
      setHistoryLoading(true)
      void loadMaterialHistory(materialId)
        .then((rows) => {
          setHistoryCache((curr) => ({ ...curr, [materialId]: rows }))
        })
        .catch(() => {
          setHistoryError('Không tải được lịch sử biến động cho hàng hóa này.')
        })
        .finally(() => {
          setHistoryLoading(false)
        })
    }
  }

  const editingMaterial = isOwner && modal === 'edit' && activeId
    ? materials.find((item) => item.id === activeId && item.is_active)
    : undefined
  const imagesMaterial = modal === 'images' && activeId
    ? materials.find((item) => item.id === activeId && item.is_active)
    : undefined
  const updatingMaterial = modal === 'quantity' && activeId
    ? materials.find((item) => item.id === activeId && item.is_active && item.usage_mode === 'flexible')
    : undefined
  const archivingMaterial = isOwner && modal === 'archive' && activeId
    ? materials.find((item) => item.id === activeId && item.is_active)
    : undefined
  const detailMaterial = detailId
    ? materials.find((item) => item.id === detailId && item.is_active) ?? null
    : null
  const detailMovements = detailMaterial ? historyCache[detailMaterial.id] ?? [] : []

  const staleEditMissing = Boolean(isOwner && modal === 'edit' && activeId && !editingMaterial)
  const staleArchiveMissing = Boolean(isOwner && modal === 'archive' && activeId && !archivingMaterial)

  function handleReceiptSuccess(result: ReceiptSuccess) {
    closeModal()
    setStatusBanner(
      `Đã lưu phiếu nhập #${shortReferenceId(result.receipt_id)}${result.replayed ? ' (phát lại cùng khóa gửi)' : ''} và cập nhật tồn kho.`,
    )
    refreshHost()
  }

  return (
    <div className="grid gap-4">
      <PageTitle
        action={(
          <div className="wb-head-actions">
            <Button onClick={() => openReceive()} type="button" variant="sage-soft">
              <PackagePlus aria-hidden="true" size={16} /> Tạo phiếu nhập
            </Button>
            {isOwner ? (
              <Button onClick={() => openModal('create')} type="button">
                <CirclePlus aria-hidden="true" size={16} /> Thêm hàng hóa
              </Button>
            ) : null}
          </div>
        )}
        description="Theo dõi toàn bộ hàng hóa đang hoạt động (bao gồm tồn bằng 0 và chưa từng nhập), giá vốn bình quân và lịch sử nhập."
        eyebrow="DANH MỤC NGUYÊN LIỆU · HÀNG HÓA"
        title="Hàng hóa"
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
          <span>Không tải được danh sách hàng hóa. Kiểm tra kết nối cơ sở dữ liệu rồi thử lại.</span>
        </div>
      ) : null}

      {staleEditMissing || staleArchiveMissing ? (
        <div className="wb-alert wb-alert-warning" role="alert">
          <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <AlertCircle aria-hidden="true" size={16} />
            <span>Không tìm thấy hàng hóa được yêu cầu hoặc mặt hàng đã ngừng hoạt động.</span>
          </span>
        </div>
      ) : null}

      <GoodsCatalogBoard
        imageUrlsByPath={imageUrlsByPath}
        isOwner={isOwner}
        materials={materials}
        onOpenArchive={(id) => openModal('archive', id)}
        onOpenDetail={openDetail}
        onOpenEdit={(id) => openModal('edit', id)}
        onOpenImages={(id) => openModal('images', id)}
        onOpenReceive={openReceive}
        onOpenQuantity={(id) => openModal('quantity', id)}
      />

      {/* Detail + Optional Per-Material History Drawer */}
      <PageSheet
        className="wb-sheet wb-sheet-narrow"
        description={
          detailMaterial
            ? `${detailMaterial.sku ? `${detailMaterial.sku} · ` : ''}${detailMaterial.category} · ${
                detailMaterial.usage_mode === 'recipe' ? 'Nguyên liệu làm sản phẩm' : 'Phụ kiện, vật tư dùng thêm'
              }`
            : ''
        }
        eyebrow="HÀNG HÓA · CHI TIẾT"
        onClose={() => setDetailId(null)}
        open={Boolean(detailMaterial)}
        title={detailMaterial?.name ?? 'Chi tiết hàng hóa'}
      >
        {detailMaterial ? (
          <div className="grid gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl border" style={{ borderColor: 'var(--theme-border)' }}>
                <span className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                  Tồn kho hiện tại
                </span>
                <strong className="block text-lg mono-num">
                  {formatQuantity(detailMaterial.quantity)} {detailMaterial.unit}
                </strong>
              </div>
              <div className="p-3 rounded-xl border" style={{ borderColor: 'var(--theme-border)' }}>
                <span className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                  Ngưỡng cảnh báo
                </span>
                <strong className="block text-lg mono-num">
                  {formatQuantity(detailMaterial.low_stock_threshold)} {detailMaterial.unit}
                </strong>
              </div>
              <div className="p-3 rounded-xl border" style={{ borderColor: 'var(--theme-border)' }}>
                <span className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                  Giá vốn bình quân
                </span>
                <strong className="block text-lg mono-num">
                  {formatCurrency(detailMaterial.cost_per_unit)}/{detailMaterial.unit}
                </strong>
              </div>
              <div className="p-3 rounded-xl border" style={{ borderColor: 'var(--theme-border)' }}>
                <span className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                  Giá trị tồn kho
                </span>
                <strong className="block text-lg mono-num">
                  {formatCurrency(detailMaterial.quantity * detailMaterial.cost_per_unit)}
                </strong>
              </div>
            </div>

            <div className="p-3 rounded-xl border text-sm" style={{ borderColor: 'var(--theme-border)', background: 'var(--theme-surface-muted)' }}>
              <strong className="block text-xs uppercase tracking-wider mb-1" style={{ color: 'var(--theme-foreground-muted)' }}>
                Ghi chú hàng hóa
              </strong>
              <span>{detailMaterial.notes || 'Chưa có ghi chú cho hàng hóa này.'}</span>
            </div>

            <div className="grid gap-2">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-xs uppercase tracking-wider" style={{ color: 'var(--theme-foreground-muted)' }}>
                  Lịch sử biến động riêng mặt hàng này
                </strong>
                <Link
                  className="text-xs font-semibold inline-flex items-center gap-1 underline"
                  href={`/inventory/history?item_id=${detailMaterial.id}`}
                  style={{ color: 'var(--theme-primary-link)' }}
                >
                  <History aria-hidden="true" size={12} /> Xem đầy đủ
                </Link>
              </div>
              {historyLoading ? (
                <p className="text-xs m-0" style={{ color: 'var(--theme-foreground-muted)' }}>
                  Đang tải biến động…
                </p>
              ) : historyError ? (
                <p className="text-xs m-0" role="alert" style={{ color: 'var(--theme-danger-foreground)' }}>
                  {historyError}
                </p>
              ) : detailMovements.length ? (
                <ul className="grid gap-2 m-0 p-0 list-none">
                  {detailMovements.slice(0, 10).map((mv) => (
                    <li
                      className="p-3 rounded-xl border text-xs flex items-center justify-between gap-2"
                      key={mv.id}
                      style={{ borderColor: 'var(--theme-border)' }}
                    >
                      <div>
                        <strong className="block">{mv.source_reference || mv.movement_type}</strong>
                        <span style={{ color: 'var(--theme-foreground-muted)' }}>
                          {formatDateTime(mv.created_at)} · {mv.actor_name}
                          {mv.reason ? ` · ${mv.reason}` : ''}
                        </span>
                      </div>
                      <strong className="mono-num">
                        {mv.quantity_delta > 0 ? '+' : '−'}
                        {formatQuantity(Math.abs(mv.quantity_delta))} {mv.item_unit_snapshot ?? detailMaterial.unit}
                      </strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs m-0" style={{ color: 'var(--theme-foreground-muted)' }}>
                  Chưa có biến động kho nào được ghi nhận cho hàng hóa này.
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2 pt-3 border-t" style={{ borderColor: 'var(--theme-border)' }}>
              {detailMaterial.usage_mode === 'flexible' && detailMaterial.quantity > 0 ? (
                <Button onClick={() => { const id = detailMaterial.id; setDetailId(null); openModal('quantity', id) }} type="button" variant="outline">
                  Cập nhật tồn
                </Button>
              ) : null}
              {isOwner ? (
                <>
                  <Button
                    onClick={() => {
                      const id = detailMaterial.id
                      setDetailId(null)
                      openModal('archive', id)
                    }}
                    type="button"
                    variant="outline"
                  >
                    <Trash2 aria-hidden="true" size={14} /> Ẩn
                  </Button>
                  <Button
                    onClick={() => {
                      const id = detailMaterial.id
                      setDetailId(null)
                      openModal('edit', id)
                    }}
                    type="button"
                    variant="outline"
                  >
                    <Pencil aria-hidden="true" size={14} /> Sửa
                  </Button>
                </>
              ) : null}
              <Button
                className="flex-1"
                onClick={() => {
                  const id = detailMaterial.id
                  setDetailId(null)
                  openReceive(id)
                }}
                type="button"
              >
                <Plus aria-hidden="true" size={14} /> Nhập thêm
              </Button>
            </div>
          </div>
        ) : null}
      </PageSheet>

      <PageSheet
        className="wb-sheet wb-sheet-narrow"
        closeHref="/goods"
        description="Nhập số lượng thực tế còn lại. Nhân viên chỉ được ghi giảm tồn cho phụ kiện, vật tư dùng thêm."
        eyebrow="HÀNG HÓA · CẬP NHẬT TỒN"
        onClose={closeModal}
        open={Boolean(updatingMaterial)}
        title={updatingMaterial ? `Cập nhật tồn ${updatingMaterial.name}` : 'Cập nhật tồn'}
      >
        {updatingMaterial ? (
          <FlexibleQuantityForm
            key={`goods-quantity-${sessionNonce}-${updatingMaterial.id}`}
            material={updatingMaterial}
            onCancel={closeModal}
            onSuccess={() => {
              closeModal()
              setStatusBanner(`Đã cập nhật số lượng tồn của "${updatingMaterial.name}".`)
              refreshHost()
            }}
            setFlexibleMaterialQuantityAction={setFlexibleMaterialQuantityAction}
          />
        ) : null}
      </PageSheet>

      {/* Shared Receipt Sheet */}
      <PageSheet
        className="wb-sheet wb-sheet-receipt"
        closeHref="/goods"
        description="Chọn hàng hóa có sẵn hoặc tạo hàng hóa mới ngay trên dòng, sau đó ghi số lượng và đơn giá."
        eyebrow="NHẬP HÀNG · PHIẾU NHẬP CHUNG"
        onClose={closeModal}
        open={modal === 'receive'}
        title="Tạo phiếu nhập"
      >
        <ReceiptEntryForm
          canReportDamage={isOwner}
          initialMaterialId={receiveMaterialId}
          initialReceiptState={initialReceiptState}
          key={`goods-rx-${sessionNonce}-${receiveMaterialId ?? 'generic'}`}
          materials={materials}
          onCancel={closeModal}
          onDiscardMediaImage={onDiscardMediaImage}
          onSuccess={handleReceiptSuccess}
          onUploadMediaFiles={onUploadMediaFiles}
          products={products}
          receiveGoodsAction={receiveGoodsAction}
          returnTo="/goods"
        />
      </PageSheet>

      {/* Material-Only Editor Sheet (Owner Only) */}
      <PageSheet
        className="wb-sheet wb-sheet-narrow"
        closeHref="/goods"
        description="Thông tin hàng hóa, đơn vị lưu kho, ngưỡng cảnh báo và chế độ sử dụng."
        eyebrow="HÀNG HÓA · BIỂU MẪU NGUYÊN LIỆU"
        onClose={closeModal}
        open={isOwner && (modal === 'create' || (modal === 'edit' && Boolean(editingMaterial)))}
        title={modal === 'edit' ? 'Sửa hàng hóa' : 'Thêm hàng hóa'}
      >
        <MaterialEditorForm
          categories={materials.map((item) => item.category)}
          imageUrls={imageUrlsByPath}
          key={`goods-mat-${sessionNonce}-${editingMaterial?.id ?? 'new'}`}
          material={editingMaterial}
          onCancel={closeModal}
          onDiscardMediaImage={onDiscardMediaImage}
          onSuccess={() => {
            closeModal()
            setStatusBanner('Đã lưu thông tin hàng hóa.')
            refreshHost()
          }}
          onUploadMediaFiles={onUploadMediaFiles}
          saveMaterialAction={saveMaterialAction}
        />
      </PageSheet>

      {/* Image Editor Sheet */}
      <PageSheet
        className="wb-sheet wb-sheet-narrow"
        closeHref="/goods"
        description="Cập nhật ảnh nhận diện cho hàng hóa (ảnh không bắt buộc đối với hàng hóa)."
        eyebrow={`HÀNG HÓA · ${imagesMaterial?.name ?? ''}`}
        onClose={closeModal}
        open={modal === 'images' && Boolean(imagesMaterial)}
        title="Ảnh hàng hóa"
      >
        {imagesMaterial ? (
          <StockImageEditorForm
            imageUrls={imageUrlsByPath}
            item={imagesMaterial}
            key={`goods-img-${sessionNonce}-${imagesMaterial.id}`}
            onCancel={closeModal}
            onDiscardMediaImage={onDiscardMediaImage}
            onSuccess={() => {
              closeModal()
              setStatusBanner('Đã cập nhật ảnh hàng hóa.')
              refreshHost()
            }}
            onUploadMediaFiles={onUploadMediaFiles}
            saveProductImagesAction={saveProductImagesAction}
          />
        ) : null}
      </PageSheet>

      {/* Archive Confirmation Sheet (Owner Only) */}
      <PageSheet
        className="wb-sheet wb-sheet-narrow"
        closeHref="/goods"
        description="Ẩn hàng hóa khỏi danh sách theo dõi nếu không còn sử dụng."
        eyebrow="HÀNG HÓA · ẨN MẶT HÀNG"
        onClose={closeModal}
        open={isOwner && modal === 'archive' && Boolean(archivingMaterial)}
        title="Ẩn hàng hóa?"
      >
        {archivingMaterial ? (
          <ArchiveMaterialForm
            material={archivingMaterial}
            onCancel={closeModal}
            onSuccess={() => {
              closeModal()
              setStatusBanner(`Đã ẩn hàng hóa "${archivingMaterial.name}".`)
              refreshHost()
            }}
            setInventoryItemActiveAction={setInventoryItemActiveAction}
          />
        ) : null}
      </PageSheet>
    </div>
  )
}

function ArchiveMaterialForm({
  material,
  setInventoryItemActiveAction,
  onSuccess,
  onCancel,
}: {
  material: MaterialRow
  setInventoryItemActiveAction: CatalogActions['setInventoryItemActive']
  onSuccess: () => void
  onCancel: () => void
}) {
  const handledRef = useRef(false)
  const [state, formAction, isPending] = useActionState<MutationResult<null> | null, FormData>(
    async (_prev, formData) => setInventoryItemActiveAction(formData),
    null,
  )

  useEffect(() => {
    if (state?.ok && !handledRef.current) {
      handledRef.current = true
      onSuccess()
    }
  }, [onSuccess, state])

  return (
    <div className="grid gap-4">
      <p className="m-0 text-sm">
        Bạn sắp ẩn <strong>{material.name}</strong> (tồn hiện tại:{' '}
        <strong className="mono-num">
          {formatQuantity(material.quantity)} {material.unit}
        </strong>
        ).
      </p>

      {material.quantity !== 0 ? (
        <div className="wb-alert wb-alert-error" role="alert">
          <span>
            Hệ thống yêu cầu tồn kho bằng 0 trước khi ẩn. Hãy vào{' '}
            <Link className="underline font-semibold" href="/inventory?modal=adjust">
              Kho · Điều chỉnh
            </Link>{' '}
            để đưa tồn về 0 trước.
          </span>
        </div>
      ) : null}

      {state && !state.ok ? (
        <div className="wb-alert wb-alert-error" role="alert">
          <span>{formatCatalogError(state)}</span>
        </div>
      ) : null}

      <div className="flex justify-end gap-2 pt-3 border-t" style={{ borderColor: 'var(--theme-border)' }}>
        <Button onClick={onCancel} type="button" variant="outline">
          Giữ lại
        </Button>
        <form action={formAction}>
          <input name="product_id" type="hidden" value={material.id} />
          <input name="is_active" type="hidden" value="false" />
          <Button disabled={isPending || material.quantity !== 0} type="submit" variant="destructive">
            {isPending ? 'Đang ẩn…' : 'Xác nhận ẩn'}
          </Button>
        </form>
      </div>
    </div>
  )
}
