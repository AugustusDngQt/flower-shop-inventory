'use client'

import { createUUID } from '@/lib/client/uuid'
import Link from 'next/link'
import { useActionState, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { AlertCircle, CirclePlus, Eye, EyeOff, History, ImagePlus, Pencil, Scale, Search, Sparkles } from 'lucide-react'
import { PageSheet } from '@/components/dashboard/page-sheet'
import { PageTitle } from '@/components/dashboard/page-title'
import { MaterialEditorForm } from '@/components/goods/material-editor-form'
import type { MediaFilesUploader } from '@/components/media/catalog-image-field'
import { StockImageEditorForm } from '@/components/inventory/stock-image-editor-form'
import { ProductEditorForm } from '@/components/production/product-editor-form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { formatCatalogError, normalizeDecimalInput, parseStrictDecimal } from '@/lib/client/catalog-errors'
import { clearModalQueryParams } from '@/lib/client/modal-query'
import type {
  ActionFailure,
  CatalogActions,
  CatalogRole,
  CatalogView,
  MaterialRow,
  MutationResult,
  ProductRow,
  StockRow,
  UUID,
} from '@/lib/domain/catalog-contract'
import { formatCurrency, formatQuantity } from '@/lib/domain/format'

type StockModal = 'create-material' | 'create-product' | 'edit' | 'images' | 'use' | 'adjust' | null
type KindFilter = 'all' | 'material' | 'product' | 'low'

function parseModal(value?: string): StockModal {
  if (
    value === 'create-material' ||
    value === 'create-product' ||
    value === 'edit' ||
    value === 'images' ||
    value === 'use' ||
    value === 'adjust'
  ) {
    return value
  }
  if (value === 'create') return 'create-material'
  return null
}

export function StockCatalogWorkspace({
  materials,
  products,
  imageUrlsByPath,
  role,
  view = 'active',
  hasError = false,
  requireProductImages = true,
  initialModal,
  initialId,
  initialQuery = '',
  initialFilter = 'all',
  saveMaterialAction,
  saveProductAction,
  saveProductImagesAction,
  setInventoryItemActiveAction,
  recordFlexibleUseAction,
  recordStockAdjustmentAction,
  onDiscardMediaImage,
  onUploadMediaFiles,
  disableRouterRefresh = false,
  onDataChanged,
}: {
  materials: MaterialRow[]
  products: ProductRow[]
  imageUrlsByPath: Record<string, string>
  role: CatalogRole
  view?: CatalogView
  hasError?: boolean
  requireProductImages?: boolean
  initialModal?: string
  initialId?: string
  initialQuery?: string
  initialFilter?: KindFilter
  saveMaterialAction: CatalogActions['saveMaterial']
  saveProductAction: CatalogActions['saveProduct']
  saveProductImagesAction: CatalogActions['saveProductImages']
  setInventoryItemActiveAction: CatalogActions['setInventoryItemActive']
  recordFlexibleUseAction: CatalogActions['recordFlexibleUse']
  recordStockAdjustmentAction: CatalogActions['recordStockAdjustment']
  onDiscardMediaImage?: (imageKey: string) => Promise<boolean>
  onUploadMediaFiles?: MediaFilesUploader
  disableRouterRefresh?: boolean
  onDataChanged?: () => void
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const isOwner = role === 'owner'
  const isActiveView = !isOwner || view !== 'inactive'

  const [modal, setModal] = useState<StockModal>(() => parseModal(initialModal))
  const [sessionNonce, setSessionNonce] = useState(0)
  const [activeId, setActiveId] = useState<string | undefined>(initialId)
  const [filter, setFilter] = useState<KindFilter>(initialFilter)
  const [search, setSearch] = useState(initialQuery)
  const [statusBanner, setStatusBanner] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const urlSearch = searchParams.toString()
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch)
  const [prevUrlQ, setPrevUrlQ] = useState(() => searchParams.get('q') ?? '')
  const [prevUrlFilter, setPrevUrlFilter] = useState(() => searchParams.get('filter') ?? '')

  if (prevUrlSearch !== urlSearch) {
    setPrevUrlSearch(urlSearch)
    const nextQ = searchParams.get('q') ?? ''
    if (nextQ !== prevUrlQ) {
      setPrevUrlQ(nextQ)
      setSearch(nextQ)
    }
    const rawFilter = searchParams.get('filter') ?? ''
    if (rawFilter !== prevUrlFilter) {
      setPrevUrlFilter(rawFilter)
      setFilter(rawFilter === 'low' ? 'low' : 'all')
    }
    const nextModal = parseModal(searchParams.get('modal') ?? undefined)
    if (nextModal) {
      setActiveId(searchParams.get('id') ?? undefined)
      setActionError(null)
      setSessionNonce((n) => n + 1)
      setModal(nextModal)
    } else {
      setModal(null)
    }
  }

  const combinedRows: StockRow[] = useMemo(() => {
    const mats = materials.filter((m) => m.is_active === isActiveView)
    const prods = products.filter((p) => p.is_active === isActiveView)
    return [...mats, ...prods].sort((a, b) => a.name.localeCompare(b.name, 'vi'))
  }, [isActiveView, materials, products])

  const allLookupRows: StockRow[] = useMemo(() => [...materials, ...products], [materials, products])

  const counts = useMemo(
    () => ({
      all: combinedRows.length,
      material: combinedRows.filter((i) => i.kind === 'material').length,
      product: combinedRows.filter((i) => i.kind === 'product').length,
      low: combinedRows.filter((i) => i.quantity <= i.low_stock_threshold).length,
    }),
    [combinedRows],
  )

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return combinedRows.filter((item) => {
      if (filter === 'material' && item.kind !== 'material') return false
      if (filter === 'product' && item.kind !== 'product') return false
      if (filter === 'low' && item.quantity > item.low_stock_threshold) return false
      if (!q) return true
      return `${item.name} ${item.sku ?? ''} ${item.category}`.toLowerCase().includes(q)
    })
  }, [combinedRows, filter, search])

  const flexibleMaterials = useMemo(
    () => materials.filter((m) => m.is_active && m.usage_mode === 'flexible'),
    [materials],
  )
  const activeStockRows = useMemo(
    () => [...materials.filter((m) => m.is_active), ...products.filter((p) => p.is_active)],
    [materials, products],
  )

  const editItem = isOwner && modal === 'edit' && activeId
    ? allLookupRows.find((item) => item.id === activeId)
    : undefined
  const missingEditTarget = Boolean(modal === 'edit' && activeId && (!isOwner || !editItem))

  const imageItem = modal === 'images' && activeId
    ? allLookupRows.find((item) => item.id === activeId && item.is_active)
    : undefined

  function refreshHost() {
    onDataChanged?.()
    if (!disableRouterRefresh) router.refresh()
  }

  function openModal(nextModal: Exclude<StockModal, null>, id?: UUID) {
    setActiveId(id)
    setActionError(null)
    setSessionNonce((n) => n + 1)
    setModal(nextModal)
  }

  function closeModal() {
    clearModalQueryParams()
    setModal(null)
    setActiveId(undefined)
  }

  async function handleToggleActive(item: StockRow) {
    setActionError(null)
    const fd = new FormData()
    fd.set('product_id', item.id)
    fd.set('is_active', item.is_active ? 'false' : 'true')
    const res = await setInventoryItemActiveAction(fd)
    if (!res.ok) {
      setActionError(formatCatalogError(res))
      return
    }
    setStatusBanner(item.is_active ? `Đã ẩn "${item.name}" khỏi danh mục đang dùng.` : `Đã khôi phục "${item.name}".`)
    refreshHost()
  }

  return (
    <div className="grid gap-4">
      <PageTitle
        action={(
          <div className="wb-head-actions">
            <Button asChild variant="outline">
              <Link href="/inventory/history">
                <History aria-hidden="true" size={15} /> Lịch sử kho
              </Link>
            </Button>
            {isOwner ? (
              <Button asChild variant="outline">
                <Link href={isActiveView ? '/inventory?view=inactive' : '/inventory'}>
                  {isActiveView ? 'Hàng đã ẩn' : 'Hàng đang dùng'}
                </Link>
              </Button>
            ) : null}
            {isActiveView ? (
              <Button onClick={() => openModal('use')} type="button" variant="sage-soft">
                <Sparkles aria-hidden="true" size={15} /> Ghi dùng
              </Button>
            ) : null}
            {isOwner && isActiveView ? (
              <>
                <Button onClick={() => openModal('adjust')} type="button" variant="warning">
                  <Scale aria-hidden="true" size={15} /> Điều chỉnh
                </Button>
                <Button onClick={() => openModal('create-material')} type="button" variant="secondary">
                  <CirclePlus aria-hidden="true" size={15} /> Tạo hàng hóa
                </Button>
                <Button onClick={() => openModal('create-product')} type="button">
                  <CirclePlus aria-hidden="true" size={15} /> Tạo sản phẩm
                </Button>
              </>
            ) : null}
          </div>
        )}
        description="Hiển thị thống nhất cả Hàng hóa nguyên liệu và Sản phẩm thành phẩm với nhãn loại rõ ràng, chỉnh sửa đúng trình biên tập và điều chỉnh có lý do."
        eyebrow="SỔ KHO THỐNG NHẤT · TỒN KHO"
        title={isActiveView ? 'Danh mục & tồn kho' : 'Hàng đã ẩn'}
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

      {hasError || actionError ? (
        <div className="wb-alert wb-alert-error" role="alert">
          <span>{actionError ?? 'Không tải được dữ liệu kho. Kiểm tra kết nối và migration Supabase.'}</span>
        </div>
      ) : null}

      {missingEditTarget ? (
        <div className="wb-alert wb-alert-warning" role="alert">
          <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <AlertCircle aria-hidden="true" size={16} />
            <span>
              {!isOwner
                ? 'Chỉ chủ tiệm mới có quyền chỉnh sửa thông tin mặt hàng trong kho.'
                : `Không tìm thấy mặt hàng cần chỉnh sửa (${activeId}).`}
            </span>
          </span>
        </div>
      ) : null}

      <section className="wb-panel p-3 flex items-center justify-between gap-3 flex-wrap">
        <div aria-label="Lọc loại mặt hàng" className="flex items-center gap-1 flex-wrap" role="tablist">
          {(
            [
              ['all', 'Tất cả', counts.all],
              ['material', 'Hàng hóa', counts.material],
              ['product', 'Sản phẩm', counts.product],
              ['low', 'Sắp hết', counts.low],
            ] as const
          ).map(([key, label, count]) => (
            <button
              aria-selected={filter === key}
              className="px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors"
              key={key}
              onClick={() => setFilter(key)}
              role="tab"
              style={{
                background: filter === key ? 'var(--theme-tonal)' : 'transparent',
                borderColor: filter === key ? 'var(--theme-tonal-border)' : 'transparent',
                color: filter === key ? 'var(--theme-tonal-foreground)' : 'var(--theme-foreground-muted)',
              }}
              type="button"
            >
              {label} <span className="mono-num">({count})</span>
            </button>
          ))}
        </div>

        <label
          className="flex items-center gap-2 px-3 h-9 rounded-lg border bg-white ml-auto"
          style={{ borderColor: 'var(--theme-border)' }}
        >
          <Search aria-hidden="true" size={14} />
          <input
            aria-label="Tìm tên hoặc mã SKU"
            className="bg-transparent border-0 outline-none text-xs w-52"
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm tên, mã SKU hoặc nhóm…"
            type="search"
            value={search}
          />
        </label>
      </section>

      <section className="wb-panel overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr
              className="text-xs uppercase"
              style={{ background: 'var(--theme-surface-muted)', color: 'var(--theme-foreground-muted)' }}
            >
              <th className="p-3">Mặt hàng</th>
              <th className="p-3">Phân loại</th>
              <th className="p-3 text-right">Tồn kho</th>
              <th className="p-3 text-right">Giá vốn BQ</th>
              <th className="p-3 text-right">Giá bán</th>
              <th className="p-3 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y" style={{ borderColor: 'var(--theme-border)' }}>
            {filteredRows.length ? (
              filteredRows.map((item) => {
                const isLow = item.is_active && item.quantity <= item.low_stock_threshold
                return (
                  <tr key={item.id}>
                    <td className="p-3">
                      <strong className="block">{item.name}</strong>
                      <span className="text-xs mono-num" style={{ color: 'var(--theme-foreground-muted)' }}>
                        {item.sku ? `${item.sku} · ` : ''}
                        {item.category}
                      </span>
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`wb-kind-badge ${item.kind === 'material' ? 'wb-kind-material' : 'wb-kind-product'}`}>
                          {item.kind === 'material'
                            ? `Hàng hóa · ${item.usage_mode === 'recipe' ? 'Nguyên liệu làm sản phẩm' : 'Phụ kiện, vật tư dùng thêm'}`
                            : `Sản phẩm · ${item.is_sellable ? 'Mở bán' : 'Chưa mở bán'}`}
                        </span>
                        {isLow ? <span className="wb-kind-badge wb-kind-warning">Sắp hết</span> : null}
                        {!item.is_active ? <span className="wb-kind-badge wb-kind-danger">Đã ẩn</span> : null}
                      </div>
                    </td>
                    <td className="p-3 text-right font-bold mono-num whitespace-nowrap">
                      {formatQuantity(item.quantity)} {item.unit}
                    </td>
                    <td className="p-3 text-right mono-num whitespace-nowrap">
                      {formatCurrency(item.cost_per_unit)}
                    </td>
                    <td className="p-3 text-right mono-num whitespace-nowrap">
                      {item.kind === 'product' && item.is_sellable ? formatCurrency(item.price_per_unit) : '—'}
                    </td>
                    <td className="p-3 text-right">
                      <div className="flex items-center justify-end gap-1.5 flex-wrap">
                        <Button asChild size="sm" variant="ghost">
                          <Link href={`/inventory/history?item_id=${item.id}`}>
                            <History aria-hidden="true" size={13} /> Lịch sử
                          </Link>
                        </Button>
                        {item.is_active ? (
                          <Button
                            onClick={() => openModal('images', item.id)}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            <ImagePlus aria-hidden="true" size={13} /> Ảnh
                          </Button>
                        ) : null}
                        {isOwner ? (
                          <>
                            <Button
                              onClick={() => openModal('edit', item.id)}
                              size="sm"
                              type="button"
                              variant={item.kind === 'material' ? 'secondary' : 'tonal'}
                            >
                              <Pencil aria-hidden="true" size={13} />{' '}
                              {item.kind === 'material' ? 'Sửa hàng hóa' : 'Sửa sản phẩm'}
                            </Button>
                            <Button
                              onClick={() => void handleToggleActive(item)}
                              size="sm"
                              type="button"
                              variant={item.is_active ? 'destructive' : 'sage-soft'}
                            >
                              {item.is_active ? <EyeOff aria-hidden="true" size={13} /> : <Eye aria-hidden="true" size={13} />}
                              {item.is_active ? 'Ẩn' : 'Khôi phục'}
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                )
              })
            ) : (
              <tr>
                <td className="p-8 text-center text-sm" colSpan={6} style={{ color: 'var(--theme-foreground-muted)' }}>
                  {isActiveView
                    ? 'Không tìm thấy mặt hàng phù hợp trong kho.'
                    : 'Không có mặt hàng nào đang ở trạng thái ẩn.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {/* Split Material Create / Edit Sheet */}
      <PageSheet
        className="wb-sheet wb-sheet-narrow"
        closeHref={isActiveView ? '/inventory' : '/inventory?view=inactive'}
        description="Biểu mẫu riêng cho Hàng hóa nguyên liệu (nguyên liệu làm sản phẩm hoặc phụ kiện, vật tư dùng thêm, không có giá bán)."
        eyebrow="SỔ KHO · HÀNG HÓA"
        onClose={closeModal}
        open={isOwner && (modal === 'create-material' || (modal === 'edit' && editItem?.kind === 'material'))}
        title={editItem?.kind === 'material' ? 'Sửa hàng hóa' : 'Tạo hàng hóa'}
      >
        <MaterialEditorForm
          categories={materials.map((item) => item.category)}
          imageUrls={imageUrlsByPath}
          key={`inv-mat-${sessionNonce}-${editItem?.id ?? 'new'}`}
          material={editItem?.kind === 'material' ? editItem : undefined}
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

      {/* Split Product Create / Edit Sheet */}
      <PageSheet
        className="wb-sheet wb-sheet-narrow"
        closeHref={isActiveView ? '/inventory' : '/inventory?view=inactive'}
        description="Biểu mẫu riêng cho Sản phẩm thành phẩm (giá bán và trạng thái mở bán)."
        eyebrow="SỔ KHO · SẢN PHẨM"
        onClose={closeModal}
        open={isOwner && (modal === 'create-product' || (modal === 'edit' && editItem?.kind === 'product'))}
        title={editItem?.kind === 'product' ? 'Sửa sản phẩm' : 'Tạo sản phẩm'}
      >
        <ProductEditorForm
          imageUrls={imageUrlsByPath}
          key={`inv-prod-${sessionNonce}-${editItem?.id ?? 'new'}`}
          onCancel={closeModal}
          onDiscardMediaImage={onDiscardMediaImage}
          onSuccess={() => {
            closeModal()
            setStatusBanner('Đã lưu thông tin sản phẩm.')
            refreshHost()
          }}
          onUploadMediaFiles={onUploadMediaFiles}
          product={editItem?.kind === 'product' ? editItem : undefined}
          requireImages={requireProductImages}
          saveProductAction={saveProductAction}
        />
      </PageSheet>

      {/* Image Management Sheet */}
      <PageSheet
        className="wb-sheet wb-sheet-narrow"
        closeHref="/inventory"
        description="Cập nhật ảnh nhận diện; không làm thay đổi số tồn hoặc phân loại."
        eyebrow={`SỔ KHO · ${imageItem?.name ?? ''}`}
        onClose={closeModal}
        open={modal === 'images' && Boolean(imageItem)}
        title="Ảnh mặt hàng"
      >
        {imageItem ? (
          <StockImageEditorForm
            imageUrls={imageUrlsByPath}
            item={imageItem}
            key={`inv-img-${sessionNonce}-${imageItem.id}`}
            onCancel={closeModal}
            onDiscardMediaImage={onDiscardMediaImage}
            onSuccess={() => {
              closeModal()
              setStatusBanner('Đã lưu ảnh mặt hàng.')
              refreshHost()
            }}
            onUploadMediaFiles={onUploadMediaFiles}
            requireProductImages={requireProductImages}
            saveProductImagesAction={saveProductImagesAction}
          />
        ) : null}
      </PageSheet>

      {/* Flexible-Only Manual Use Sheet */}
      <PageSheet
        className="wb-sheet wb-sheet-narrow"
        closeHref="/inventory"
        description="Chỉ liệt kê Hàng hóa ở chế độ phụ kiện, vật tư dùng thêm. Cần lý do sử dụng."
        eyebrow="VẬT TƯ LINH HOẠT"
        onClose={closeModal}
        open={modal === 'use' && isActiveView}
        title="Ghi lượng đã dùng"
      >
        <FlexibleUseForm
          flexibleMaterials={flexibleMaterials}
          key={`inv-use-${sessionNonce}`}
          onCancel={closeModal}
          onSuccess={() => {
            closeModal()
            setStatusBanner('Đã ghi trừ kho phụ kiện, vật tư dùng thêm.')
            refreshHost()
          }}
          recordFlexibleUseAction={recordFlexibleUseAction}
        />
      </PageSheet>

      {/* Owner Stock Adjustment Sheet */}
      <PageSheet
        className="wb-sheet wb-sheet-narrow"
        closeHref="/inventory"
        description="Điều chỉnh kiểm kho hoặc ghi nhận hao hụt với lý do bắt buộc."
        eyebrow="CHỦ TIỆM · KIỂM KHO"
        onClose={closeModal}
        open={modal === 'adjust' && isOwner && isActiveView}
        title="Hao hụt và điều chỉnh"
      >
        <StockAdjustmentForm
          items={activeStockRows}
          key={`inv-adj-${sessionNonce}`}
          onCancel={closeModal}
          onSuccess={() => {
            closeModal()
            setStatusBanner('Đã ghi điều chỉnh tồn kho.')
            refreshHost()
          }}
          recordStockAdjustmentAction={recordStockAdjustmentAction}
        />
      </PageSheet>
    </div>
  )
}

function FlexibleUseForm({
  flexibleMaterials,
  recordFlexibleUseAction,
  onSuccess,
  onCancel,
}: {
  flexibleMaterials: MaterialRow[]
  recordFlexibleUseAction: CatalogActions['recordFlexibleUse']
  onSuccess: () => void
  onCancel: () => void
}) {
  const [productId, setProductId] = useState('')
  const [quantity, setQuantity] = useState('')
  const [reason, setReason] = useState('')
  const [idempotencyKey, setIdempotencyKey] = useState<UUID>(() => createUUID())
  const [localFailure, setLocalFailure] = useState<ActionFailure | null>(null)
  const handledRef = useRef<string | null>(null)

  const [state, formAction, isPending] = useActionState<MutationResult<{ id: UUID }> | null, FormData>(
    async (_prev, formData) => {
      const qtyNum = parseStrictDecimal(quantity)
      if (!productId || !Number.isFinite(qtyNum) || qtyNum <= 0 || !reason.trim()) {
        const err: ActionFailure = {
          ok: false,
          code: 'INVALID_LINE',
          message: 'Chọn phụ kiện, vật tư dùng thêm, nhập lượng dùng > 0 và lý do sử dụng.',
          retryable: false,
        }
        setLocalFailure(err)
        return err
      }
      setLocalFailure(null)
      const res = await recordFlexibleUseAction(formData)
      if (!res.ok) setLocalFailure(res)
      return res
    },
    null,
  )

  useEffect(() => {
    if (state?.ok && handledRef.current !== state.data.id) {
      handledRef.current = state.data.id
      onSuccess()
    }
  }, [onSuccess, state])

  const activeError = localFailure ?? (state && !state.ok ? state : null)

  if (!flexibleMaterials.length) {
    return (
      <p className="text-sm m-0" style={{ color: 'var(--theme-foreground-muted)' }}>
        Chưa có Hàng hóa nào ở chế độ phụ kiện, vật tư dùng thêm.
      </p>
    )
  }

  return (
    <form action={formAction} className="grid gap-3.5" noValidate>
      <input name="idempotency_key" type="hidden" value={idempotencyKey} />
      <input name="product_id" type="hidden" value={productId} />

      {activeError ? (
        <div className="wb-alert wb-alert-error" role="alert">
          <div className="grid gap-2 w-full">
            <span>{formatCatalogError(activeError)}</span>
            {activeError.code === 'KEY_CONFLICT' ? (
              <Button onClick={() => setIdempotencyKey(createUUID())} size="sm" type="button" variant="outline">
                Tạo mã gửi mới
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="grid gap-1.5">
        <Label htmlFor="use-material-id">Phụ kiện, vật tư dùng thêm</Label>
        <Select onValueChange={setProductId} value={productId}>
          <SelectTrigger className="w-full bg-white" id="use-material-id">
            <SelectValue placeholder="Chưa chọn vật tư…" />
          </SelectTrigger>
          <SelectContent>
            {flexibleMaterials.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.name} · còn {formatQuantity(m.quantity)} {m.unit}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="use-quantity">Lượng đã dùng</Label>
        <Input
          id="use-quantity"
          inputMode="decimal"
          name="quantity"
          onChange={(e) => setQuantity(normalizeDecimalInput(e.target.value))}
          placeholder="Ví dụ: 1"
          value={quantity}
        />
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="use-reason">Lý do sử dụng</Label>
        <Textarea
          id="use-reason"
          name="reason"
          onChange={(e) => setReason(e.target.value)}
          placeholder="Ví dụ: Gói quà tặng khách hoặc dùng tại quầy"
          rows={3}
          value={reason}
        />
      </div>

      <div className="flex justify-end gap-2 pt-3 border-t" style={{ borderColor: 'var(--theme-border)' }}>
        <Button disabled={isPending} onClick={onCancel} type="button" variant="outline">
          Hủy
        </Button>
        <Button disabled={isPending} type="submit">
          {isPending ? 'Đang ghi…' : 'Ghi trừ kho'}
        </Button>
      </div>
    </form>
  )
}

function StockAdjustmentForm({
  items,
  recordStockAdjustmentAction,
  onSuccess,
  onCancel,
}: {
  items: StockRow[]
  recordStockAdjustmentAction: CatalogActions['recordStockAdjustment']
  onSuccess: () => void
  onCancel: () => void
}) {
  const [productId, setProductId] = useState('')
  const [quantityDelta, setQuantityDelta] = useState('')
  const [incomingCost, setIncomingCost] = useState('')
  const [reason, setReason] = useState('')
  const [idempotencyKey, setIdempotencyKey] = useState<UUID>(() => createUUID())
  const [localFailure, setLocalFailure] = useState<ActionFailure | null>(null)
  const handledRef = useRef<string | null>(null)

  const [state, formAction, isPending] = useActionState<MutationResult<{ id: UUID }> | null, FormData>(
    async (_prev, formData) => {
      const deltaNum = parseStrictDecimal(quantityDelta)
      if (!productId || !Number.isFinite(deltaNum) || deltaNum === 0 || !reason.trim()) {
        const err: ActionFailure = {
          ok: false,
          code: 'INVALID_LINE',
          message: 'Chọn mặt hàng, nhập chênh lệch khác 0 và ghi rõ lý do điều chỉnh.',
          retryable: false,
        }
        setLocalFailure(err)
        return err
      }
      if (incomingCost.trim()) {
        const costNum = parseStrictDecimal(incomingCost)
        if (!Number.isFinite(costNum) || costNum < 0) {
          const err: ActionFailure = {
            ok: false,
            code: 'INVALID_LINE',
            message: 'Giá vốn bổ sung phải >= 0 hoặc để trống.',
            retryable: false,
          }
          setLocalFailure(err)
          return err
        }
      }
      setLocalFailure(null)
      const res = await recordStockAdjustmentAction(formData)
      if (!res.ok) setLocalFailure(res)
      return res
    },
    null,
  )

  useEffect(() => {
    if (state?.ok && handledRef.current !== state.data.id) {
      handledRef.current = state.data.id
      onSuccess()
    }
  }, [onSuccess, state])

  const activeError = localFailure ?? (state && !state.ok ? state : null)

  return (
    <form action={formAction} className="grid gap-3.5" noValidate>
      <input name="idempotency_key" type="hidden" value={idempotencyKey} />
      <input name="product_id" type="hidden" value={productId} />

      {activeError ? (
        <div className="wb-alert wb-alert-error" role="alert">
          <div className="grid gap-2 w-full">
            <span>{formatCatalogError(activeError)}</span>
            {activeError.code === 'KEY_CONFLICT' ? (
              <Button onClick={() => setIdempotencyKey(createUUID())} size="sm" type="button" variant="outline">
                Tạo mã gửi mới
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="grid gap-1.5">
        <Label htmlFor="adjust-item-id">Mặt hàng trong kho</Label>
        <Select onValueChange={setProductId} value={productId}>
          <SelectTrigger className="w-full bg-white" id="adjust-item-id">
            <SelectValue placeholder="Chưa chọn mặt hàng…" />
          </SelectTrigger>
          <SelectContent>
            {items.map((it) => (
              <SelectItem key={it.id} value={it.id}>
                [{it.kind === 'material' ? 'Hàng hóa' : 'Sản phẩm'}] {it.name} · còn {formatQuantity(it.quantity)} {it.unit}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="adjust-delta">Thay đổi số lượng (+/-)</Label>
        <Input
          id="adjust-delta"
          inputMode="decimal"
          name="quantity_delta"
          onChange={(e) => setQuantityDelta(normalizeDecimalInput(e.target.value))}
          placeholder="Số âm để hao hụt, số dương để bổ sung"
          value={quantityDelta}
        />
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="adjust-incoming-cost">Giá vốn mỗi đơn vị khi bổ sung (đ, bỏ trống nếu không có)</Label>
        <Input
          id="adjust-incoming-cost"
          inputMode="decimal"
          name="incoming_unit_cost"
          onChange={(e) => setIncomingCost(normalizeDecimalInput(e.target.value))}
          placeholder="Để trống nếu giảm tồn hoặc giữ giá vốn cũ"
          value={incomingCost}
        />
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="adjust-reason">Lý do kiểm kho</Label>
        <Textarea
          id="adjust-reason"
          name="reason"
          onChange={(e) => setReason(e.target.value)}
          placeholder="Ví dụ: Kiểm kho cuối ngày hoặc hoa héo hỏng"
          rows={3}
          value={reason}
        />
      </div>

      <div className="flex justify-end gap-2 pt-3 border-t" style={{ borderColor: 'var(--theme-border)' }}>
        <Button disabled={isPending} onClick={onCancel} type="button" variant="outline">
          Hủy
        </Button>
        <Button disabled={isPending} type="submit">
          {isPending ? 'Đang lưu…' : 'Ghi điều chỉnh'}
        </Button>
      </div>
    </form>
  )
}
