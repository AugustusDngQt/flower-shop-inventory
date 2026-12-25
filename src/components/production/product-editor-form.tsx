'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { CatalogImageField, type CatalogMediaPhoto, type MediaFilesUploader } from '@/components/media/catalog-image-field'
import { formatCatalogError, parseStrictDecimal } from '@/lib/client/catalog-errors'
import type { CatalogActions, MutationResult, ProductRow, UUID } from '@/lib/domain/catalog-contract'

type SaveResult = MutationResult<{ id: UUID }> | null

export function ProductEditorForm({
  product,
  imageUrls = {},
  requireImages = true,
  saveProductAction,
  onDiscardMediaImage,
  onUploadMediaFiles,
  onSuccess,
  onCancel,
}: {
  product?: ProductRow
  imageUrls?: Record<string, string>
  requireImages?: boolean
  saveProductAction: CatalogActions['saveProduct']
  onDiscardMediaImage?: (imageKey: string) => Promise<boolean>
  onUploadMediaFiles?: MediaFilesUploader
  onSuccess?: (savedId: UUID) => void
  onCancel?: () => void
}) {
  const [name, setName] = useState(product?.name ?? '')
  const [sku, setSku] = useState(product?.sku ?? '')
  const [category, setCategory] = useState(product?.category ?? '')
  const [unit, setUnit] = useState(product?.unit ?? '')
  const [pricePerUnit, setPricePerUnit] = useState(product ? String(product.price_per_unit) : '0')
  const [isSellable, setIsSellable] = useState(product?.is_sellable ?? true)
  const [threshold, setThreshold] = useState(product ? String(product.low_stock_threshold) : '0')
  const [notes, setNotes] = useState(product?.notes ?? '')
  const [photos, setPhotos] = useState<CatalogMediaPhoto[]>(() =>
    (product?.image_paths ?? []).map((path) => ({ path, url: imageUrls[path] ?? '' })),
  )
  const [isUploading, setIsUploading] = useState(false)

  const formRef = useRef<HTMLFormElement>(null)
  const handledSuccessRef = useRef<string | null>(null)

  const [state, formAction, isPending] = useActionState<SaveResult, FormData>(
    async (_prev, formData) => {
      if (!name.trim()) {
        return { ok: false, code: 'INVALID_LINE', field: 'name', message: 'Tên sản phẩm không được để trống.', retryable: false }
      }
      if (!unit.trim()) {
        return { ok: false, code: 'INVALID_LINE', field: 'unit', message: 'Đơn vị bán không được để trống.', retryable: false }
      }
      const priceVal = parseStrictDecimal(pricePerUnit)
      if (!Number.isFinite(priceVal) || priceVal < 0) {
        return { ok: false, code: 'INVALID_LINE', field: 'price_per_unit', message: 'Giá bán không được âm.', retryable: false }
      }
      const thresholdVal = parseStrictDecimal(threshold)
      if (!Number.isFinite(thresholdVal) || thresholdVal < 0) {
        return { ok: false, code: 'INVALID_LINE', field: 'low_stock_threshold', message: 'Ngưỡng tồn thấp phải từ 0 trở lên.', retryable: false }
      }
      if (requireImages && !photos.length) {
        return { ok: false, code: 'IMAGE_INVALID', field: 'image_paths', message: 'Cần ít nhất 1 ảnh nhận diện cho sản phẩm.', retryable: false }
      }
      return saveProductAction(formData)
    },
    null,
  )

  useEffect(() => {
    if (!state) return
    if (state.ok) {
      if (handledSuccessRef.current !== state.data.id) {
        handledSuccessRef.current = state.data.id
        onSuccess?.(state.data.id)
      }
      return
    }
    if (state.field) {
      requestAnimationFrame(() => {
        const target = formRef.current?.querySelector<HTMLElement>(`[data-field="${state.field}"]`)
        target?.focus()
      })
    }
  }, [onSuccess, state])

  return (
    <form action={formAction} className="grid gap-4" noValidate ref={formRef}>
      <input name="id" type="hidden" value={product?.id ?? ''} />
      <input name="is_sellable" type="hidden" value={isSellable ? 'true' : 'false'} />

      {state && !state.ok ? (
        <div className="wb-alert wb-alert-error" role="alert">
          <span style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <AlertCircle aria-hidden="true" size={16} style={{ marginTop: 2, flexShrink: 0 }} />
            <span>{formatCatalogError(state)}</span>
          </span>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="prod-name">Tên sản phẩm</Label>
          <Input
            aria-invalid={state && !state.ok && state.field === 'name' ? true : undefined}
            autoComplete="off"
            data-field="name"
            id="prod-name"
            name="name"
            onChange={(e) => setName(e.target.value)}
            placeholder="Ví dụ: Bó hoa Sớm mai"
            required
            value={name}
          />
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="prod-sku">Mã SKU (tùy chọn)</Label>
          <Input
            aria-invalid={state && !state.ok && state.field === 'sku' ? true : undefined}
            data-field="sku"
            id="prod-sku"
            name="sku"
            onChange={(e) => setSku(e.target.value)}
            placeholder="Ví dụ: P-DAILY"
            value={sku}
          />
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="prod-category">Nhóm sản phẩm</Label>
          <Input
            data-field="category"
            id="prod-category"
            name="category"
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Bó hoa, giỏ hoa, lẵng…"
            value={category}
          />
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="prod-unit">Đơn vị thành phẩm</Label>
          <Input
            aria-invalid={state && !state.ok && state.field === 'unit' ? true : undefined}
            data-field="unit"
            id="prod-unit"
            name="unit"
            onChange={(e) => setUnit(e.target.value)}
            placeholder="bó, giỏ, lẵng…"
            required
            value={unit}
          />
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="prod-price">Giá bán mỗi đơn vị (đ)</Label>
          <Input
            aria-invalid={state && !state.ok && state.field === 'price_per_unit' ? true : undefined}
            data-field="price_per_unit"
            id="prod-price"
            inputMode="decimal"
            name="price_per_unit"
            onChange={(e) => setPricePerUnit(e.target.value)}
            placeholder="Ví dụ: 350000"
            required
            value={pricePerUnit}
          />
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="prod-threshold">Báo sắp hết khi còn</Label>
          <Input
            aria-invalid={state && !state.ok && state.field === 'low_stock_threshold' ? true : undefined}
            data-field="low_stock_threshold"
            id="prod-threshold"
            inputMode="decimal"
            name="low_stock_threshold"
            onChange={(e) => setThreshold(e.target.value)}
            placeholder="Ví dụ: 2"
            required
            value={threshold}
          />
        </div>

        <div className="sm:col-span-2">
          <label className="inline-flex items-center gap-2.5 text-sm font-medium cursor-pointer">
            <input
              checked={isSellable}
              id="prod-is-sellable"
              onChange={(e) => setIsSellable(e.target.checked)}
              type="checkbox"
            />
            <span>Mở bán tại quầy (hiển thị trong danh sách Bán hàng)</span>
          </label>
        </div>

        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="prod-notes">Ghi chú mẫu hoa</Label>
          <Textarea
            data-field="notes"
            id="prod-notes"
            name="notes"
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Phong cách cắm, mô tả mẫu hoặc ghi chú quầy bán…"
            rows={2}
            value={notes}
          />
        </div>
      </div>

      <CatalogImageField
        entity="catalog"
        onDiscardMediaImage={onDiscardMediaImage}
        onPhotosChange={setPhotos}
        onUploadMediaFiles={onUploadMediaFiles}
        onUploadingChange={setIsUploading}
        photos={photos}
        required={requireImages}
      />

      <p className="text-xs m-0" style={{ color: 'var(--theme-foreground-muted)' }}>
        Thành phẩm được nhập tồn bằng lệnh Làm sản phẩm từ nguyên liệu trong kho, không nhập qua phiếu mua hàng.
      </p>

      <div className="flex justify-end gap-2 pt-3 border-t" style={{ borderColor: 'var(--theme-border)' }}>
        {onCancel ? (
          <Button disabled={isPending} onClick={onCancel} type="button" variant="outline">
            Hủy
          </Button>
        ) : null}
        <Button disabled={isPending || isUploading} type="submit">
          {isPending ? 'Đang lưu…' : product ? 'Lưu sản phẩm' : 'Tạo sản phẩm'}
        </Button>
      </div>
    </form>
  )
}
