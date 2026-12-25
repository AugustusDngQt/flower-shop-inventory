'use client'

import Link from 'next/link'
import { useActionState, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { AlertCircle, BookOpen, CirclePlus, ImageIcon, ImagePlus, MoreVertical, Pencil, Scissors, Search, Trash2 } from 'lucide-react'
import { PageSheet } from '@/components/dashboard/page-sheet'
import { PageTitle } from '@/components/dashboard/page-title'
import type { MediaFilesUploader } from '@/components/media/catalog-image-field'
import { StockImageEditorForm } from '@/components/inventory/stock-image-editor-form'
import { ProductEditorForm } from '@/components/production/product-editor-form'
import { ProductionBatchForm } from '@/components/production/production-batch-form'
import { QuickAddQuantityPopover } from '@/components/production/quick-add-quantity-popover'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { formatCatalogError } from '@/lib/client/catalog-errors'
import { clearModalQueryParams } from '@/lib/client/modal-query'
import type {
  CatalogActions,
  CatalogRole,
  MaterialRow,
  MutationResult,
  ProductRow,
  ProductionDefaults,
  UUID,
} from '@/lib/domain/catalog-contract'
import { formatCurrency, formatQuantity } from '@/lib/domain/format'
import { invalidateStockData } from '@/lib/queries/policy'

type ProductionModal = 'create' | 'edit' | 'images' | 'add' | 'archive' | null

function parseModal(value?: string): ProductionModal {
  if (value === 'create' || value === 'edit' || value === 'images' || value === 'add' || value === 'archive') {
    return value
  }
  return null
}

export function ProductionCatalogWorkspace({
  products,
  materials,
  imageUrlsByPath,
  productionDefaults,
  recipeCount,
  role,
  hasError = false,
  requireProductImages = true,
  initialModal,
  initialId,
  initialProductId,
  addProductAction,
  saveProductAction,
  saveProductImagesAction,
  setInventoryItemActiveAction,
  onDiscardMediaImage,
  onUploadMediaFiles,
  disableRouterRefresh = false,
  userId,
}: {
  products: ProductRow[]
  materials: MaterialRow[]
  imageUrlsByPath: Record<string, string>
  productionDefaults: ProductionDefaults
  recipeCount: number
  role: CatalogRole
  hasError?: boolean
  requireProductImages?: boolean
  initialModal?: string
  initialId?: string
  initialProductId?: string
  addProductAction: CatalogActions['addProduct']
  saveProductAction: CatalogActions['saveProduct']
  saveProductImagesAction: CatalogActions['saveProductImages']
  setInventoryItemActiveAction: CatalogActions['setInventoryItemActive']
  onDiscardMediaImage?: (imageKey: string) => Promise<boolean>
  onUploadMediaFiles?: MediaFilesUploader
  disableRouterRefresh?: boolean
  userId: string
}) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const searchParams = useSearchParams()
  const isOwner = role === 'owner'
  const activeProducts = useMemo(() => products.filter((p) => p.is_active), [products])

  const [modal, setModal] = useState<ProductionModal>(() => parseModal(initialModal))
  const [sessionNonce, setSessionNonce] = useState(0)
  const [activeId, setActiveId] = useState<string | undefined>(initialId)
  const [addProductId, setAddProductId] = useState<string | undefined>(initialProductId)
  const [query, setQuery] = useState('')
  const [quickAddProductId, setQuickAddProductId] = useState<UUID | null>(null)
  const [statusBanner, setStatusBanner] = useState<string | null>(null)
  const urlSearch = searchParams.toString()
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch)

  if (prevUrlSearch !== urlSearch) {
    setPrevUrlSearch(urlSearch)
    const nextModal = parseModal(searchParams.get('modal') ?? undefined)
    if (nextModal) {
      const nextId = searchParams.get('id') ?? undefined
      const nextProduct = searchParams.get('product') ?? undefined
      setActiveId(nextId)
      setAddProductId(nextModal === 'add' ? nextProduct ?? nextId : undefined)
      setSessionNonce((n) => n + 1)
      setModal(nextModal)
    } else {
      setModal(null)
    }
  }

  function refreshHost() {
    void invalidateStockData(queryClient, userId, role)
    if (!disableRouterRefresh) router.refresh()
  }

  function openModal(nextModal: Exclude<ProductionModal, null>, id?: UUID) {
    setQuickAddProductId(null)
    setActiveId(id)
    setAddProductId(nextModal === 'add' ? id : undefined)
    setSessionNonce((n) => n + 1)
    setModal(nextModal)
  }

  function closeModal() {
    clearModalQueryParams()
    setModal(null)
    setActiveId(undefined)
    setAddProductId(undefined)
  }

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return activeProducts
    return activeProducts.filter((p) => `${p.name} ${p.sku ?? ''} ${p.category}`.toLowerCase().includes(q))
  }, [activeProducts, query])

  const editItem = isOwner && modal === 'edit' && activeId
    ? activeProducts.find((p) => p.id === activeId)
    : undefined
  const imageItem = modal === 'images' && activeId
    ? activeProducts.find((p) => p.id === activeId)
    : undefined
  const archiveItem = isOwner && modal === 'archive' && activeId
    ? activeProducts.find((p) => p.id === activeId)
    : undefined

  const staleEditMissing = Boolean(isOwner && modal === 'edit' && activeId && !editItem)
  // An old add link without a product refers to creating a new product.
  const isCreatingBatch = modal === 'create' || (modal === 'add' && !addProductId)

  return (
    <div className="grid gap-4">
      <PageTitle
        action={(
          <div className="wb-head-actions">
            {isOwner ? (
              <Button asChild variant="info">
                <Link href="/production/recipes">
                  <BookOpen aria-hidden="true" size={15} /> Công thức ({recipeCount})
                </Link>
              </Button>
            ) : null}
            <Button onClick={() => openModal('create')} type="button">
              <CirclePlus aria-hidden="true" size={15} /> Tạo sản phẩm
            </Button>
          </div>
        )}
        description="Danh mục thành phẩm do tiệm sản xuất. Làm sản phẩm tiêu hao Hàng hóa theo lần làm gần nhất hoặc công thức."
        eyebrow="XƯỞNG HOA · LÀM SẢN PHẨM"
        title="Làm sản phẩm"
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
          <span>Không đọc được danh sách sản phẩm hoặc lượng nguyên liệu gợi ý.</span>
        </div>
      ) : null}

      {staleEditMissing ? (
        <div className="wb-alert wb-alert-warning" role="alert">
          <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <AlertCircle aria-hidden="true" size={16} />
            <span>Không tìm thấy sản phẩm cần chỉnh sửa hoặc sản phẩm đã ngừng theo dõi.</span>
          </span>
        </div>
      ) : null}

      <section className="wb-panel p-3 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 text-sm">
          <strong>{activeProducts.length} sản phẩm</strong>
          {isOwner ? (
            <>
              <span style={{ color: 'var(--theme-foreground-muted)' }}>·</span>
              <span style={{ color: 'var(--theme-foreground-muted)' }}>{recipeCount} công thức đã lưu</span>
            </>
          ) : null}
        </div>

        <label
          className="flex items-center gap-2 px-3 h-9 rounded-lg border bg-white w-full sm:w-auto sm:ml-auto min-w-0"
          style={{ borderColor: 'var(--theme-border)' }}
        >
          <Search aria-hidden="true" size={14} />
          <input
            aria-label="Tìm sản phẩm theo tên hoặc mã SKU"
            className="bg-transparent border-0 outline-none text-xs flex-1 min-w-0 sm:w-52"
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm tên sản phẩm, mã SKU…"
            type="search"
            value={query}
          />
        </label>
      </section>

      {filteredProducts.length ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredProducts.map((product) => {
            const firstPath = product.image_paths[0]
            const imageUrl = firstPath ? imageUrlsByPath[firstPath] : undefined
            const def = productionDefaults[product.id]
            const low = product.quantity <= product.low_stock_threshold

            return (
              <article className="wb-panel flex flex-col overflow-hidden" key={product.id}>
                <div
                  className="relative aspect-[4/3] border-b overflow-hidden"
                  style={{ borderColor: 'var(--theme-border)', background: 'var(--theme-surface-muted)' }}
                >
                  {imageUrl ? (
                    <img alt={product.name} className="w-full h-full object-cover block" src={imageUrl} />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                      <ImageIcon aria-hidden="true" size={22} />
                      <span>Chưa có ảnh sản phẩm</span>
                    </div>
                  )}
                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 flex-wrap">
                    <span className="wb-kind-badge wb-kind-product">Sản phẩm</span>
                    <span className={`wb-kind-badge ${product.is_sellable ? 'wb-kind-material' : 'wb-kind-warning'}`}>
                      {product.is_sellable ? 'Đang mở bán' : 'Chưa mở bán'}
                    </span>
                    {low ? <span className="wb-kind-badge wb-kind-warning">Sắp hết</span> : null}
                  </div>
                  <div className="absolute top-2.5 right-2.5">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          aria-label={`Thao tác với ${product.name}`}
                          className="grid place-items-center w-7 h-7 rounded-lg border bg-white/95 cursor-pointer"
                          style={{ borderColor: 'var(--theme-border)' }}
                          type="button"
                        >
                          <MoreVertical aria-hidden="true" size={14} />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => window.setTimeout(() => setQuickAddProductId(product.id), 0)}>
                          <Scissors aria-hidden="true" size={14} /> Thêm số lượng
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => openModal('images', product.id)}>
                          <ImagePlus aria-hidden="true" size={14} /> Quản lý ảnh
                        </DropdownMenuItem>
                        {isOwner ? (
                          <>
                            <DropdownMenuItem onSelect={() => openModal('edit', product.id)}>
                              <Pencil aria-hidden="true" size={14} /> Sửa sản phẩm
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                              <Link href={`/production/recipes?modal=edit&product=${product.id}`}>
                                <BookOpen aria-hidden="true" size={14} /> Công thức nguyên liệu
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onSelect={() => openModal('archive', product.id)} variant="destructive">
                              <Trash2 aria-hidden="true" size={14} /> Ẩn sản phẩm
                            </DropdownMenuItem>
                          </>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>

                <div className="p-3.5 flex-1 flex flex-col gap-2.5 min-w-0">
                  <div className="grid gap-0.5 min-w-0">
                    <h2 className="text-base font-bold m-0 truncate">{product.name}</h2>
                    <span className="text-xs mono-num truncate" style={{ color: 'var(--theme-foreground-muted)' }}>
                      {product.sku ? `${product.sku} · ` : ''}
                      {product.category}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl" style={{ background: 'var(--theme-surface-muted)' }}>
                    <div>
                      <span className="block text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                        Giá bán
                      </span>
                      <strong className="text-lg font-bold mono-num" style={{ color: 'var(--theme-primary-link)' }}>
                        {product.is_sellable ? formatCurrency(product.price_per_unit) : '—'}
                      </strong>
                      <span className="block text-xs mono-num" style={{ color: 'var(--theme-foreground-muted)' }}>
                        Vốn {formatCurrency(product.cost_per_unit)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                        Sẵn tại quầy
                      </span>
                      <strong className="text-lg font-bold mono-num">
                        {formatQuantity(product.quantity)} {product.unit}
                      </strong>
                      <span className="block text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                        {def?.source === 'latest'
                          ? 'ĐM gần nhất'
                          : def?.source === 'recipe'
                            ? 'Có công thức'
                            : 'Chưa có ĐM'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 mt-auto pt-2 border-t" style={{ borderColor: 'var(--theme-border)' }}>
                    <QuickAddQuantityPopover
                      addProductAction={addProductAction}
                      materials={materials}
                      onOpenChange={(nextOpen) => setQuickAddProductId(nextOpen ? product.id : null)}
                      onOpenManualSheet={(id) => openModal('add', id)}
                      onSuccess={(addedQuantity) => {
                        setQuickAddProductId(null)
                        setStatusBanner(
                          `Đã thêm ${formatQuantity(addedQuantity)} ${product.unit} "${product.name}" vào kho và tự cập nhật số lượng hàng hóa.`,
                        )
                        refreshHost()
                      }}
                      open={quickAddProductId === product.id}
                      product={product}
                      productionDefaults={productionDefaults}
                    >
                      <Button className="flex-1" size="sm" type="button">
                        <Scissors aria-hidden="true" size={14} /> Thêm số lượng
                      </Button>
                    </QuickAddQuantityPopover>
                    {isOwner ? (
                      <Button
                        aria-label={`Sửa ${product.name}`}
                        onClick={() => openModal('edit', product.id)}
                        size="sm"
                        type="button"
                        variant="secondary"
                      >
                        <Pencil aria-hidden="true" size={14} /> Sửa
                      </Button>
                    ) : null}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <div className="wb-panel p-10 text-center grid gap-2 justify-items-center">
          <strong>{activeProducts.length ? 'Không tìm thấy sản phẩm phù hợp' : 'Chưa có sản phẩm nào'}</strong>
          <p className="text-sm m-0" style={{ color: 'var(--theme-foreground-muted)' }}>
            {activeProducts.length
              ? 'Thử đổi từ khóa tìm kiếm khác.'
              : 'Tạo sản phẩm mới bằng cách nhập tên, số lượng và nguyên liệu sử dụng.'}
          </p>
        </div>
      )}

      {/* Make Product Sheet */}
      <PageSheet
        className="wb-sheet"
        closeHref="/production"
        description={isCreatingBatch
          ? 'Nhập tên sản phẩm mới, số lượng và nguyên liệu sử dụng cho mẻ đầu tiên.'
          : 'Nhập số lượng cần làm thêm. Nguyên liệu tự tính theo lần làm gần nhất hoặc công thức; nhập thêm giá phụ kiện nếu có.'}
        eyebrow="XƯỞNG HOA · LÀM SẢN PHẨM"
        onClose={closeModal}
        open={isCreatingBatch || (modal === 'add' && Boolean(addProductId))}
        title={isCreatingBatch ? 'Tạo sản phẩm' : 'Thêm số lượng'}
      >
        <ProductionBatchForm
          addProductAction={addProductAction}
          mode={isCreatingBatch ? 'create' : 'add'}
          requireImages={requireProductImages}
          onDiscardMediaImage={onDiscardMediaImage}
          onUploadMediaFiles={onUploadMediaFiles}
          initialOutputId={addProductId}
          key={`prod-make-${modal}-${sessionNonce}-${addProductId ?? 'default'}`}
          materials={materials}
          onCancel={closeModal}
          onSuccess={() => {
            closeModal()
            setStatusBanner('Đã thêm sản phẩm vào kho và trừ nguyên liệu tương ứng.')
            refreshHost()
          }}
          productionDefaults={productionDefaults}
          products={products}
        />
      </PageSheet>

      {/* Product metadata editor (Owner Only) */}
      <PageSheet
        className="wb-sheet wb-sheet-narrow"
        closeHref="/production"
        description="Biểu mẫu riêng cho Sản phẩm: giá bán, trạng thái mở bán và ảnh nhận diện."
        eyebrow="XƯỞNG HOA · SẢN PHẨM"
        onClose={closeModal}
        open={isOwner && modal === 'edit' && Boolean(editItem)}
        title="Sửa sản phẩm"
      >
        <ProductEditorForm
          imageUrls={imageUrlsByPath}
          key={`prod-edit-${sessionNonce}-${editItem?.id ?? 'new'}`}
          onCancel={closeModal}
          onDiscardMediaImage={onDiscardMediaImage}
          onSuccess={() => {
            closeModal()
            setStatusBanner('Đã lưu thông tin sản phẩm.')
            refreshHost()
          }}
          onUploadMediaFiles={onUploadMediaFiles}
          product={editItem}
          requireImages={requireProductImages}
          saveProductAction={saveProductAction}
        />
      </PageSheet>

      {/* Product Images Sheet (Owner & Employee) */}
      <PageSheet
        className="wb-sheet wb-sheet-narrow"
        closeHref="/production"
        description="Quản lý ảnh nhận diện của sản phẩm mà không làm thay đổi giá bán hoặc tồn kho."
        eyebrow={`XƯỞNG HOA · ${imageItem?.name ?? ''}`}
        onClose={closeModal}
        open={modal === 'images' && Boolean(imageItem)}
        title="Ảnh sản phẩm"
      >
        {imageItem ? (
          <StockImageEditorForm
            imageUrls={imageUrlsByPath}
            item={imageItem}
            key={`prod-img-${sessionNonce}-${imageItem.id}`}
            onCancel={closeModal}
            onDiscardMediaImage={onDiscardMediaImage}
            onSuccess={() => {
              closeModal()
              setStatusBanner('Đã cập nhật ảnh sản phẩm.')
              refreshHost()
            }}
            onUploadMediaFiles={onUploadMediaFiles}
            requireProductImages={requireProductImages}
            saveProductImagesAction={saveProductImagesAction}
          />
        ) : null}
      </PageSheet>

      {/* Archive Product Sheet (Owner Only) */}
      <PageSheet
        className="wb-sheet wb-sheet-narrow"
        closeHref="/production"
        description="Ẩn sản phẩm khỏi danh sách theo dõi nếu không còn bán hoặc sản xuất."
        eyebrow="XƯỞNG HOA · ẨN SẢN PHẨM"
        onClose={closeModal}
        open={isOwner && modal === 'archive' && Boolean(archiveItem)}
        title="Ẩn sản phẩm?"
      >
        {archiveItem ? (
          <ArchiveProductForm
            onCancel={closeModal}
            onSuccess={() => {
              closeModal()
              setStatusBanner(`Đã ẩn sản phẩm "${archiveItem.name}".`)
              refreshHost()
            }}
            product={archiveItem}
            setInventoryItemActiveAction={setInventoryItemActiveAction}
          />
        ) : null}
      </PageSheet>
    </div>
  )
}

function ArchiveProductForm({
  product,
  setInventoryItemActiveAction,
  onSuccess,
  onCancel,
}: {
  product: ProductRow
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
        Bạn sắp ẩn sản phẩm <strong>{product.name}</strong> (tồn hiện tại:{' '}
        <strong className="mono-num">
          {formatQuantity(product.quantity)} {product.unit}
        </strong>
        ).
      </p>
      {product.quantity !== 0 ? (
        <div className="wb-alert wb-alert-error" role="alert">
          <span>
            Hệ thống yêu cầu tồn kho bằng 0 trước khi ẩn. Vào{' '}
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
          <input name="product_id" type="hidden" value={product.id} />
          <input name="is_active" type="hidden" value="false" />
          <Button disabled={isPending || product.quantity !== 0} type="submit" variant="destructive">
            {isPending ? 'Đang ẩn…' : 'Xác nhận ẩn'}
          </Button>
        </form>
      </div>
    </div>
  )
}
