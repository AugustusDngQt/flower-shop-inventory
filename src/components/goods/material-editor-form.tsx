'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { CatalogImageField, type CatalogMediaPhoto, type MediaFilesUploader } from '@/components/media/catalog-image-field'
import { formatCatalogError, parseStrictDecimal } from '@/lib/client/catalog-errors'
import type { CatalogActions, MaterialRow, MaterialUsageMode, MutationResult, UUID } from '@/lib/domain/catalog-contract'
import { CREATE_CATEGORY_OPTION, materialCategoryOptions, materialUnitOptions } from '@/lib/domain/material-options'

type SaveResult = MutationResult<{ id: UUID }> | null

export function MaterialEditorForm({
  material,
  categories = [],
  imageUrls = {},
  saveMaterialAction,
  onDiscardMediaImage,
  onUploadMediaFiles,
  onSuccess,
  onCancel,
}: {
  material?: MaterialRow
  categories?: string[]
  imageUrls?: Record<string, string>
  saveMaterialAction: CatalogActions['saveMaterial']
  onDiscardMediaImage?: (imageKey: string) => Promise<boolean>
  onUploadMediaFiles?: MediaFilesUploader
  onSuccess?: (savedId: UUID) => void
  onCancel?: () => void
}) {
  const [name, setName] = useState(material?.name ?? '')
  const [sku, setSku] = useState(material?.sku ?? '')
  const [category, setCategory] = useState(material?.category ?? '')
  const [isCreatingCategory, setIsCreatingCategory] = useState(false)
  const [unit, setUnit] = useState(material?.unit ?? '')
  const [usageMode, setUsageMode] = useState<MaterialUsageMode>(material?.usage_mode ?? 'recipe')
  const [isPackaging, setIsPackaging] = useState(material?.is_packaging ?? false)
  const [threshold, setThreshold] = useState(material ? String(material.low_stock_threshold) : '0')
  const [notes, setNotes] = useState(material?.notes ?? '')
  const [photos, setPhotos] = useState<CatalogMediaPhoto[]>(() =>
    (material?.image_paths ?? []).map((path) => ({ path, url: imageUrls[path] ?? '' })),
  )
  const [isUploading, setIsUploading] = useState(false)

  const formRef = useRef<HTMLFormElement>(null)
  const handledSuccessRef = useRef<string | null>(null)

  const [state, formAction, isPending] = useActionState<SaveResult, FormData>(
    async (_prev, formData) => {
      if (!name.trim()) {
        return { ok: false, code: 'INVALID_LINE', field: 'name', message: 'Tên hàng hóa không được để trống.', retryable: false }
      }
      if (!unit.trim()) {
        return { ok: false, code: 'INVALID_LINE', field: 'unit', message: 'Đơn vị lưu kho không được để trống.', retryable: false }
      }
      if (isCreatingCategory && !category.trim()) {
        return { ok: false, code: 'INVALID_LINE', field: 'category', message: 'Nhập tên nhóm mới hoặc chọn nhóm có sẵn.', retryable: false }
      }
      const thresholdVal = parseStrictDecimal(threshold)
      if (!Number.isFinite(thresholdVal) || thresholdVal < 0) {
        return { ok: false, code: 'INVALID_LINE', field: 'low_stock_threshold', message: 'Ngưỡng cảnh báo phải từ 0 trở lên.', retryable: false }
      }
      return saveMaterialAction(formData)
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
      <input name="id" type="hidden" value={material?.id ?? ''} />
      <input name="usage_mode" type="hidden" value={usageMode} />
      <input name="is_packaging" type="hidden" value={String(isPackaging)} />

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
          <Label htmlFor="mat-name">Tên hàng hóa</Label>
          <Input
            aria-invalid={state && !state.ok && state.field === 'name' ? true : undefined}
            autoComplete="off"
            data-field="name"
            id="mat-name"
            name="name"
            onChange={(e) => setName(e.target.value)}
            placeholder="Ví dụ: Hồng Đà Lạt"
            required
            value={name}
          />
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="mat-sku">Mã SKU (tùy chọn)</Label>
          <Input
            aria-invalid={state && !state.ok && (state.field === 'sku' || state.field === 'new_material.sku') ? true : undefined}
            data-field="sku"
            id="mat-sku"
            name="sku"
            onChange={(e) => setSku(e.target.value)}
            placeholder="Ví dụ: M-ROSE"
            value={sku}
          />
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="mat-category">Nhóm</Label>
          <input name="category" type="hidden" value={category} />
          {isCreatingCategory ? (
            <>
              <div className="flex gap-2">
                <Input
                  aria-invalid={state && !state.ok && state.field === 'category' ? true : undefined}
                  autoFocus
                  className="min-w-0 flex-1"
                  data-field="category"
                  id="mat-category"
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Ví dụ: Hoa giả"
                  value={category}
                />
                <Button onClick={() => { setCategory(material?.category ?? ''); setIsCreatingCategory(false) }} type="button" variant="outline">Hủy</Button>
              </div>
              <small className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                Nhóm mới sẽ xuất hiện sau khi lưu hàng hóa.
              </small>
            </>
          ) : (
            <Select
              onValueChange={(value) => {
                if (value === CREATE_CATEGORY_OPTION) {
                  setCategory('')
                  setIsCreatingCategory(true)
                } else {
                  setCategory(value)
                }
              }}
              value={category}
            >
              <SelectTrigger className="w-full" data-field="category" id="mat-category"><SelectValue placeholder="Chọn nhóm" /></SelectTrigger>
              <SelectContent>
                {materialCategoryOptions(categories, category).map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}
                <SelectItem value={CREATE_CATEGORY_OPTION}>+ Tạo nhóm mới</SelectItem>
              </SelectContent>
            </Select>
          )}
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="mat-unit">Đơn vị lưu kho</Label>
          <input name="unit" type="hidden" value={unit} />
          <Select onValueChange={setUnit} value={unit}>
            <SelectTrigger aria-invalid={state && !state.ok && state.field === 'unit' ? true : undefined} className="w-full" data-field="unit" id="mat-unit"><SelectValue placeholder="Chọn đơn vị" /></SelectTrigger>
            <SelectContent>{materialUnitOptions(unit).map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent>
          </Select>
          {material ? (
            <small className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
              Đơn vị được giữ cố định sau khi mặt hàng có tồn kho, lịch sử hoặc công thức.
            </small>
          ) : null}
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="mat-usage-mode">Cách sử dụng</Label>
          <Select onValueChange={(v) => { setUsageMode(v as MaterialUsageMode); if (v !== 'flexible') setIsPackaging(false) }} value={usageMode}>
            <SelectTrigger className="w-full bg-white" data-field="usage_mode" id="mat-usage-mode">
              <SelectValue placeholder="Chọn cách sử dụng" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="recipe">Nguyên liệu làm sản phẩm</SelectItem>
              <SelectItem value="flexible">Phụ kiện, vật tư dùng thêm</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-2 sm:col-span-2">
          <input checked={isPackaging} className="size-4 accent-emerald-700" id="mat-is-packaging" onChange={(e) => { setIsPackaging(e.target.checked); if (e.target.checked) setUsageMode('flexible') }} type="checkbox" />
          <Label htmlFor="mat-is-packaging">Vật liệu đóng gói</Label>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="mat-threshold">Báo sắp hết khi còn</Label>
          <Input
            aria-invalid={state && !state.ok && state.field === 'low_stock_threshold' ? true : undefined}
            data-field="low_stock_threshold"
            id="mat-threshold"
            inputMode="decimal"
            name="low_stock_threshold"
            onChange={(e) => setThreshold(e.target.value)}
            placeholder="Ví dụ: 10"
            required
            value={threshold}
          />
        </div>

        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="mat-notes">Ghi chú hàng hóa</Label>
          <Textarea
            data-field="notes"
            id="mat-notes"
            name="notes"
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Quy cách đóng gói, màu sắc hoặc lưu ý sử dụng…"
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
        required={false}
      />

      <p className="text-xs m-0" style={{ color: 'var(--theme-foreground-muted)' }}>
        Tồn đầu kỳ và giá vốn bình quân của hàng hóa được ghi nhận thông qua phiếu nhập kho.
      </p>

      <div className="flex justify-end gap-2 pt-3 border-t" style={{ borderColor: 'var(--theme-border)' }}>
        {onCancel ? (
          <Button disabled={isPending} onClick={onCancel} type="button" variant="outline">
            Hủy
          </Button>
        ) : null}
        <Button disabled={isPending || isUploading} type="submit">
          {isPending ? 'Đang lưu…' : material ? 'Lưu hàng hóa' : 'Tạo hàng hóa'}
        </Button>
      </div>
    </form>
  )
}
