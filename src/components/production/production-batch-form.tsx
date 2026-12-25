'use client'

import { createUUID } from '@/lib/client/uuid'
import { useActionState, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, Plus, Trash2 } from 'lucide-react'
import { CatalogImageField, type CatalogMediaPhoto, type MediaFilesUploader } from '@/components/media/catalog-image-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatCatalogError, normalizeDecimalInput, parseStrictDecimal, roundScale } from '@/lib/client/catalog-errors'
import {
  buildProductionDraftFromDefaults,
  deriveRateFromBatchTotal,
  rescaleDraftRows,
  type ScaledProductionInputDraft,
} from '@/lib/client/production-scaling'
import { PRODUCT_UNITS } from '@/lib/domain/catalog-contract'
import { createProductionBatchFormSchema } from '@/lib/domain/production-validation'
import type {
  ActionFailure,
  CatalogActions,
  MaterialRow,
  MutationResult,
  ProductRow,
  ProductionDefaults,
  ProductUnit,
  UUID,
} from '@/lib/domain/catalog-contract'
import { formatCurrency, formatQuantity } from '@/lib/domain/format'

type MakeResult = MutationResult<{ id: UUID }> | null

export function ProductionBatchForm({
  mode = 'add',
  requireImages = false,
  onDiscardMediaImage,
  onUploadMediaFiles,
  products,
  materials,
  productionDefaults,
  initialOutputId,
  addProductAction,
  onSuccess,
  onCancel,
}: {
  mode?: 'create' | 'add'
  requireImages?: boolean
  onDiscardMediaImage?: (imageKey: string) => Promise<boolean>
  onUploadMediaFiles?: MediaFilesUploader
  products: ProductRow[]
  materials: MaterialRow[]
  productionDefaults: ProductionDefaults
  initialOutputId?: UUID
  addProductAction: CatalogActions['addProduct']
  onSuccess?: (runId: UUID) => void
  onCancel?: () => void
}) {
  const isCreating = mode === 'create'
  const [productName, setProductName] = useState('')
  const [productUnit, setProductUnit] = useState<ProductUnit>('bó')
  const [pricePerUnit, setPricePerUnit] = useState('0')
  const [photos, setPhotos] = useState<CatalogMediaPhoto[]>([])
  const [isUploading, setIsUploading] = useState(false)
  const activeProducts = useMemo(() => products.filter((p) => p.is_active), [products])
  const recipeMaterials = useMemo(
    () => materials.filter((m) => m.is_active && m.usage_mode === 'recipe'),
    [materials],
  )

  const preselectedProduct = initialOutputId
    ? activeProducts.find((p) => p.id === initialOutputId) ?? null
    : null
  const missingInitialWarning = Boolean(initialOutputId && !preselectedProduct)

  const outputId = preselectedProduct?.id ?? ''
  const [outputQuantity, setOutputQuantity] = useState('1')
  const [accessoryCost, setAccessoryCost] = useState('0')
  const [note, setNote] = useState('')
  const [idempotencyKey, setIdempotencyKey] = useState<UUID>(() => createUUID())

  const initialDraft = useMemo(
    () => {
      return buildProductionDraftFromDefaults(outputId, '1', productionDefaults, recipeMaterials, materials)
    },
    // Initialize once for the selected product; the sheet remounts for each product.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const [inputs, setInputs] = useState<ScaledProductionInputDraft[]>(initialDraft.inputs)
  const incompleteDefaults = initialDraft.incomplete
  const defaultSource = initialDraft.source
  const handledRef = useRef<string | null>(null)
  const [localFailure, setLocalFailure] = useState<ActionFailure | null>(null)

  const serializedInputs = useMemo(
    () =>
      inputs
        .map((row) => ({
          material_id: row.material_id,
          quantity_used: parseStrictDecimal(row.quantity_used),
        }))
        .filter((row) => row.material_id || Number.isFinite(row.quantity_used)),
    [inputs],
  )

  const estimatedBatchCost = useMemo(() => {
    const inputCost = serializedInputs.reduce((sum, row) => {
      const mat = recipeMaterials.find((m) => m.id === row.material_id)
      if (!mat || !Number.isFinite(row.quantity_used) || row.quantity_used <= 0) return sum
      return sum + roundScale(row.quantity_used * mat.cost_per_unit, 2)
    }, 0)
    const extraCost = parseStrictDecimal(accessoryCost)
    return roundScale(inputCost + (Number.isFinite(extraCost) && extraCost >= 0 ? extraCost : 0), 2)
  }, [accessoryCost, recipeMaterials, serializedInputs])
  const outputQuantityNumber = parseStrictDecimal(outputQuantity)
  const estimatedUnitCost = Number.isFinite(outputQuantityNumber) && outputQuantityNumber > 0
    ? estimatedBatchCost / outputQuantityNumber
    : Number.POSITIVE_INFINITY
  const [actionState, formAction, isPending] = useActionState<MakeResult, FormData>(
    async (_prev, formData) => {
      setLocalFailure(null)
      const validated = createProductionBatchFormSchema(isCreating ? estimatedUnitCost : undefined)
        .safeParse(Object.fromEntries(formData.entries()))
      if (!validated.success) {
        const issue = validated.error.issues[0]
        const priceIssue = issue?.path[0] === 'new_product_price' && issue.message.includes('cao hơn')
        const err: ActionFailure = {
          ok: false,
          code: priceIssue ? 'PRICE_BELOW_COST' : 'INVALID_LINE',
          field: issue?.path.join('.') || undefined,
          message: issue?.message ?? 'Thông tin sản xuất chưa hợp lệ.',
          retryable: false,
        }
        setLocalFailure(err)
        return err
      }
      if (isCreating && requireImages && !photos.length) {
        const err: ActionFailure = { ok: false, code: 'IMAGE_INVALID', message: 'Cần ít nhất 1 ảnh nhận diện cho sản phẩm.', retryable: false }
        setLocalFailure(err)
        return err
      }

      setLocalFailure(null)
      const res = await addProductAction(formData)
      if (!res.ok) setLocalFailure(res)
      return res
    },
    null,
  )

  useEffect(() => {
    if (actionState?.ok && handledRef.current !== actionState.data.id) {
      handledRef.current = actionState.data.id
      onSuccess?.(actionState.data.id)
    }
  }, [actionState, onSuccess])

  function handleOutputQuantityChange(nextQty: string) {
    setOutputQuantity(nextQty)
    setInputs((curr) => rescaleDraftRows(curr, nextQty))
  }

  const activeError = localFailure ?? (actionState && !actionState.ok ? actionState : null)

  return (
    <form action={formAction} className="grid gap-4" noValidate>
      <input name="production_mode" type="hidden" value={mode} />
      <input name="idempotency_key" type="hidden" value={idempotencyKey} />
      <input name="output_product_id" type="hidden" value={outputId} />
      <input name="inputs" type="hidden" value={JSON.stringify(serializedInputs)} />

      {missingInitialWarning ? (
        <div className="wb-alert wb-alert-warning" role="alert">
          <span style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <AlertCircle aria-hidden="true" size={16} style={{ marginTop: 2, flexShrink: 0 }} />
            <span>Không tìm thấy sản phẩm từ liên kết đã chọn hoặc sản phẩm đã ngừng theo dõi.</span>
          </span>
        </div>
      ) : null}

      {activeError ? (
        <div className="wb-alert wb-alert-error" role="alert">
          <div className="grid gap-2 w-full">
            <span>{formatCatalogError(activeError)}</span>
            {activeError.code === 'KEY_CONFLICT' ? (
              <div>
                <Button
                  onClick={() => {
                    setIdempotencyKey(createUUID())
                    setLocalFailure(null)
                  }}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Tạo mã gửi mới
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          {isCreating ? (
            <>
              <Label htmlFor="make-output-name">Tên sản phẩm</Label>
              <Input id="make-output-name" name="new_product_name" onChange={(e) => setProductName(e.target.value)}
                placeholder="Ví dụ: Bó hoa Sớm mai" required value={productName} />
            </>
          ) : preselectedProduct ? (
            <>
              <Label htmlFor="make-output-product">Sản phẩm làm thêm</Label>
              <Input id="make-output-product" readOnly value={preselectedProduct.name} />
            </>
          ) : null}
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="make-output-quantity">Số lượng sản phẩm thêm vào kho</Label>
          <Input
            id="make-output-quantity"
            inputMode="decimal"
            name="output_quantity"
            onChange={(e) => handleOutputQuantityChange(normalizeDecimalInput(e.target.value))}
            placeholder="Ví dụ: 2"
            required
            value={outputQuantity}
          />
        </div>

        {isCreating ? (
          <>
            <div className="grid gap-1.5">
              <Label htmlFor="make-output-unit">Đơn vị thành phẩm</Label>
              <input name="new_product_unit" type="hidden" value={productUnit} />
              <Select onValueChange={(value) => setProductUnit(value as ProductUnit)} value={productUnit}>
                <SelectTrigger className="w-full bg-white" id="make-output-unit">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRODUCT_UNITS.map((unit) => <SelectItem key={unit} value={unit}>{unit}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="make-output-price">Giá bán</Label>
              <Input aria-invalid={activeError?.field === 'new_product_price' || undefined} id="make-output-price" inputMode="decimal" name="new_product_price"
                onChange={(e) => setPricePerUnit(normalizeDecimalInput(e.target.value))} value={pricePerUnit} />
            </div>
          </>
        ) : null}

        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="make-note">Ghi chú lệnh làm hàng</Label>
          <Input
            id="make-note"
            name="note"
            onChange={(e) => setNote(e.target.value)}
            placeholder="Làm sẵn trưng quầy / mẻ buổi sáng…"
            value={note}
          />
        </div>
      </div>

      {isCreating ? (
        <>
          <CatalogImageField entity="catalog" photos={photos} onPhotosChange={setPhotos}
            onUploadingChange={setIsUploading} onDiscardMediaImage={onDiscardMediaImage}
            onUploadMediaFiles={onUploadMediaFiles} required={requireImages} />
          <p className="text-sm m-0" style={{ color: 'var(--theme-foreground-muted)' }}>
            Nhập tổng nguyên liệu dùng cho mẻ đầu tiên. Hệ thống lưu mức dùng cho mỗi sản phẩm để tự tính khi thêm số lượng lần sau.
          </p>
        </>
      ) : null}

      {!isCreating && outputId ? (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="wb-kind-badge wb-kind-material">
            {defaultSource === 'latest'
              ? 'Gợi ý từ lần làm gần nhất'
              : defaultSource === 'recipe'
                ? 'Gợi ý từ công thức'
                : 'Chưa có công thức lưu sẵn'}
          </span>
          <span style={{ color: 'var(--theme-foreground-muted)' }}>
            Tổng lượng tự nhân 1 lần theo số sản phẩm đầu ra và chỉ liệt kê Hàng hóa đang hoạt động.
          </span>
        </div>
      ) : null}

      {incompleteDefaults ? (
        <div className="wb-alert wb-alert-warning" role="note">
          <span style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <AlertCircle aria-hidden="true" size={16} style={{ marginTop: 2, flexShrink: 0 }} />
            <span>
              Một số nguyên liệu từ lần làm gần nhất hoặc công thức đã ngừng hoạt động nên đã được loại khỏi gợi ý. Kiểm tra kỹ trước khi ghi nhận.
            </span>
          </span>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-2 pt-3 border-t" style={{ borderColor: 'var(--theme-border)' }}>
        <div>
          <p className="wb-eyebrow" style={{ fontSize: 11 }}>
            NGUYÊN LIỆU LÀM SẢN PHẨM
          </p>
          <h3 className="m-0 text-sm font-bold">Vật liệu tiêu hao</h3>
        </div>
        <Button
          disabled={!recipeMaterials.length}
          onClick={() =>
            setInputs((curr) => [
              ...curr,
              { line_id: createUUID(), material_id: '', quantity_per_output: 0, quantity_used: '' },
            ])
          }
          size="sm"
          type="button"
          variant="outline"
        >
          <Plus aria-hidden="true" size={14} /> Thêm nguyên liệu
        </Button>
      </div>

      {recipeMaterials.length ? (
        <div className="grid gap-2.5">
          {inputs.map((row, index) => {
            const mat = recipeMaterials.find((m) => m.id === row.material_id)
            return (
              <fieldset
                className="grid gap-2.5 sm:grid-cols-[1.5fr_1fr_auto] items-end p-3 rounded-xl border"
                key={row.line_id}
                style={{ borderColor: 'var(--theme-border)', background: 'var(--theme-surface-muted)' }}
              >
                <legend className="text-xs font-semibold px-1" style={{ color: 'var(--theme-foreground-muted)' }}>
                  Nguyên liệu {index + 1}
                </legend>
                <div className="grid gap-1">
                  <Label htmlFor={`make-in-mat-${row.line_id}`}>Nguyên liệu</Label>
                  <Select
                    onValueChange={(val) =>
                      setInputs((curr) =>
                        curr.map((item) => (item.line_id === row.line_id ? { ...item, material_id: val } : item)),
                      )
                    }
                    value={row.material_id}
                  >
                    <SelectTrigger className="w-full bg-white" id={`make-in-mat-${row.line_id}`}>
                      <SelectValue placeholder="Chưa chọn nguyên liệu…" />
                    </SelectTrigger>
                    <SelectContent>
                      {recipeMaterials.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.name} · tồn {formatQuantity(m.quantity)} {m.unit}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid gap-1">
                  <Label htmlFor={`make-in-qty-${row.line_id}`}>
                    Tổng lượng dùng {mat ? `(${mat.unit})` : ''}
                  </Label>
                  <Input
                    className="bg-white"
                    id={`make-in-qty-${row.line_id}`}
                    inputMode="decimal"
                    onChange={(e) => {
                      const val = normalizeDecimalInput(e.target.value)
                      const nextRate = deriveRateFromBatchTotal(val, outputQuantity)
                      setInputs((curr) =>
                        curr.map((item) =>
                          item.line_id === row.line_id
                            ? { ...item, quantity_used: val, quantity_per_output: nextRate }
                            : item,
                        ),
                      )
                    }}
                    placeholder="Ví dụ: 4"
                    value={row.quantity_used}
                  />
                </div>

                {inputs.length > 1 ? (
                  <Button
                    aria-label={`Xóa nguyên liệu ${index + 1}`}
                    onClick={() => setInputs((curr) => curr.filter((item) => item.line_id !== row.line_id))}
                    size="icon-sm"
                    type="button"
                    variant="ghost"
                  >
                    <Trash2 aria-hidden="true" size={14} />
                  </Button>
                ) : null}
              </fieldset>
            )
          })}
        </div>
      ) : (
        <p className="text-xs m-0" style={{ color: 'var(--theme-foreground-muted)' }}>
          Chưa có nguyên liệu theo công thức nào đang hoạt động.
        </p>
      )}

      <div className="grid gap-1.5 pt-3 border-t" style={{ borderColor: 'var(--theme-border)' }}>
        <Label htmlFor="make-accessory-cost">Giá ước tính phụ kiện (đ)</Label>
        <Input
          id="make-accessory-cost"
          name="accessory_cost"
          type="number"
          min="0"
          step="0.01"
          onChange={(event) => setAccessoryCost(event.target.value)}
          value={accessoryCost}
        />
        <p className="m-0 text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
          Khoản này cộng vào giá vốn mẻ làm; số lượng phụ kiện trong kho không thay đổi.
        </p>
      </div>

      <div
        className="flex items-center justify-between gap-3 pt-3 border-t flex-wrap"
        style={{ borderColor: 'var(--theme-border)' }}
      >
        <div className="text-sm">
          Ước tính giá vốn mẻ làm:{' '}
          <strong className="mono-num" style={{ color: 'var(--theme-primary-link)' }}>
            {formatCurrency(estimatedBatchCost)}
          </strong>
        </div>
        <div className="flex items-center gap-2 ml-auto">
          {onCancel ? (
            <Button disabled={isPending} onClick={onCancel} type="button" variant="outline">
              Hủy
            </Button>
          ) : null}
          <Button disabled={isPending || isUploading || (!isCreating && !outputId)} type="submit">
            {isPending ? 'Đang ghi nhận…' : isCreating ? 'Tạo sản phẩm' : 'Thêm số lượng'}
          </Button>
        </div>
      </div>
    </form>
  )
}
