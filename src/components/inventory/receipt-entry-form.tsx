'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { AlertCircle, AlertTriangle, ArrowRightLeft, ChevronDown, Plus, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react'
import { isR2MediaImageKey } from '@/lib/domain/media-images'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { CatalogImageField, type CatalogMediaPhoto, type MediaFilesUploader } from '@/components/media/catalog-image-field'
import {
  computeReceiptLinePreview,
  formatCatalogError,
  normalizeDecimalInput,
  normalizeSkuValue,
  parseStrictDecimal,
  roundScale,
  todayLocalDate,
  validateReceiptTargetLink,
} from '@/lib/client/catalog-errors'
import type {
  ActionFailure,
  CatalogActions,
  MaterialRow,
  MaterialUsageMode,
  ProductRow,
  ReceiptActionState,
  ReceiptLineInput,
  ReceiptSuccess,
  UUID,
} from '@/lib/domain/catalog-contract'
import { formatCurrency, formatQuantity } from '@/lib/domain/format'
import {
  canStoreInUnit,
  CREATE_CATEGORY_OPTION,
  materialCategoryOptions,
  materialUnitOptions,
  purchaseUnitsForStock,
  stockUnitsForPurchase,
} from '@/lib/domain/material-options'

type LineMode = 'existing' | 'new'

type DraftLine = {
  line_id: UUID
  mode: LineMode
  material_id: string
  new_name: string
  new_sku: string
  new_category: string
  new_category_is_custom: boolean
  new_unit: string
  new_usage_mode: MaterialUsageMode
  new_low_stock_threshold: string
  new_notes: string
  purchase_quantity: string
  purchase_unit: string
  conversion_factor: string
  unit_price_purchase: string
  waste_quantity_base: string
  waste_reason: string
}

type PendingModeSwitch = {
  lineId: UUID
  lineIndex: number
  targetMode: LineMode
  dirtyItems: string[]
}

const INITIAL_LINE_ID = '00000000-0000-4000-8000-000000000001'
const FIELD_LABEL_CLASS = 'block h-[18px] leading-[18px] text-[12.5px] font-semibold truncate'
const CONTROL_CLASS = 'h-10 min-h-10 bg-white'

function createClientUuid(): UUID {
  const bytes = new Uint8Array(16)
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256)
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function createEmptyLine(lineId: UUID, material?: MaterialRow | null): DraftLine {
  return {
    line_id: lineId,
    mode: 'existing',
    material_id: material?.id ?? '',
    new_name: '',
    new_sku: '',
    new_category: '',
    new_category_is_custom: false,
    new_unit: '',
    new_usage_mode: 'recipe',
    new_low_stock_threshold: '0',
    new_notes: '',
    purchase_quantity: '',
    purchase_unit: material?.unit ?? '',
    conversion_factor: '1',
    unit_price_purchase: '',
    waste_quantity_base: '0',
    waste_reason: '',
  }
}

function resolveFieldSelectorKey(field: string | undefined): string | undefined {
  if (!field) return undefined
  if (field === 'new_sku') return 'new_material.sku'
  if (field === 'new_name') return 'new_material.name'
  if (field === 'new_unit') return 'new_material.unit'
  if (field === 'new_threshold') return 'new_material.low_stock_threshold'
  return field
}

function getLineModeDirtyItems(
  line: DraftLine,
  activeMaterials: MaterialRow[],
  canReportDamage: boolean,
): string[] {
  const items: string[] = []
  const selectedMaterial = line.mode === 'existing'
    ? activeMaterials.find((material) => material.id === line.material_id)
    : undefined

  if (line.mode === 'existing') {
    if (line.material_id) {
      items.push(`Hàng hóa: ${selectedMaterial?.name ?? line.material_id}`)
    }
    if (line.purchase_unit.trim() && (!selectedMaterial || line.purchase_unit.trim() !== selectedMaterial.unit)) {
      items.push(`Đơn vị mua: ${line.purchase_unit.trim()}`)
    }
  } else {
    if (line.new_name.trim()) items.push(`Tên: "${line.new_name.trim()}"`)
    if (normalizeSkuValue(line.new_sku)) items.push(`Mã SKU: ${normalizeSkuValue(line.new_sku)}`)
    if (line.new_category.trim() || line.new_category_is_custom) {
      items.push(`Nhóm: ${line.new_category.trim() || 'Tạo nhóm mới'}`)
    }
    if (line.purchase_unit.trim()) items.push(`Đơn vị mua: ${line.purchase_unit.trim()}`)
    if (line.new_unit.trim()) items.push(`Đơn vị lưu kho: ${line.new_unit.trim()}`)
    if (line.new_usage_mode !== 'recipe') items.push('Cách dùng: Phụ kiện, vật tư dùng thêm')
    const threshold = line.new_low_stock_threshold.trim()
    if (threshold && threshold !== '0') items.push(`Ngưỡng cảnh báo: ${threshold}`)
    if (line.new_notes.trim()) items.push(`Ghi chú hàng hóa: "${line.new_notes.trim()}"`)
  }

  if (line.purchase_quantity.trim()) {
    const unitLabel = line.purchase_unit.trim()
    items.push(`Số lượng nhập: ${line.purchase_quantity.trim()}${unitLabel ? ` ${unitLabel}` : ''}`)
  }

  const factor = line.conversion_factor.trim()
  if (factor && factor !== '1') {
    const stockUnit = line.mode === 'existing' ? selectedMaterial?.unit ?? '' : line.new_unit.trim()
    items.push(`Quy cách: 1 ${line.purchase_unit.trim() || 'ĐV mua'} = ${factor}${stockUnit ? ` ${stockUnit}` : ''}`)
  }

  if (line.unit_price_purchase.trim()) {
    const parsedPrice = parseStrictDecimal(line.unit_price_purchase)
    items.push(
      `Đơn giá mua: ${Number.isFinite(parsedPrice) ? formatCurrency(parsedPrice) : line.unit_price_purchase.trim()}`,
    )
  }

  if (canReportDamage) {
    const waste = line.waste_quantity_base.trim()
    if (waste && waste !== '0') items.push(`Hao hụt: ${waste}`)
    if (line.waste_reason.trim()) items.push(`Lý do hao hụt: "${line.waste_reason.trim()}"`)
  }

  return items
}

export function ReceiptEntryForm({
  materials,
  products = [],
  canReportDamage,
  initialMaterialId,
  initialReceiptState,
  returnTo = '/receipts',
  receiveGoodsAction,
  onDiscardMediaImage,
  onUploadMediaFiles,
  onSuccess,
  onCancel,
}: {
  materials: MaterialRow[]
  products?: ProductRow[]
  canReportDamage: boolean
  initialMaterialId?: UUID
  initialReceiptState?: ReceiptActionState
  returnTo?: '/receipts' | '/goods'
  receiveGoodsAction: CatalogActions['receiveGoods']
  onDiscardMediaImage?: (imageKey: string) => Promise<boolean>
  onUploadMediaFiles?: MediaFilesUploader
  onSuccess?: (result: ReceiptSuccess) => void
  onCancel?: () => void
}) {
  const activeMaterials = useMemo(() => materials.filter((m) => m.is_active), [materials])
  const targetValidation = useMemo(
    () => validateReceiptTargetLink(initialMaterialId, materials, products),
    [initialMaterialId, materials, products],
  )

  const [receivedAt, setReceivedAt] = useState(todayLocalDate)
  const [note, setNote] = useState('')
  const [photos, setPhotos] = useState<CatalogMediaPhoto[]>([])
  const [isUploading, setIsUploading] = useState(false)
  const [lines, setLines] = useState<DraftLine[]>(() => [
    createEmptyLine(INITIAL_LINE_ID, targetValidation.preselectedMaterial),
  ])
  const [openLineId, setOpenLineId] = useState<UUID | null>(() =>
    initialReceiptState && initialReceiptState.ok === false && initialReceiptState.line_id
      ? initialReceiptState.line_id
      : INITIAL_LINE_ID,
  )
  const [pendingModeSwitch, setPendingModeSwitch] = useState<PendingModeSwitch | null>(null)
  const categoryOptions = useMemo(() => materialCategoryOptions([
    ...materials.map((material) => material.category),
    ...lines.filter((line) => line.mode === 'new').map((line) => line.new_category),
  ]), [materials, lines])
  const [idempotencyKey, setIdempotencyKey] = useState<UUID>('')

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const hydratedId = createClientUuid()
      setLines((current) => current.map((line) =>
        line.line_id === INITIAL_LINE_ID ? { ...line, line_id: hydratedId } : line,
      ))
      setOpenLineId((current) => (current === INITIAL_LINE_ID ? hydratedId : current))
      setIdempotencyKey(createClientUuid())
    })
    return () => cancelAnimationFrame(frame)
  }, [])

  const formRef = useRef<HTMLFormElement>(null)
  const [localFailure, setLocalFailure] = useState<ActionFailure | null>(
    initialReceiptState && initialReceiptState.ok === false ? initialReceiptState : null,
  )

  const [actionState, setActionState] = useState<ReceiptActionState>(initialReceiptState ?? { ok: null })
  const [isPending, setIsPending] = useState(false)

  function failWith(failure: ActionFailure) {
    if (failure.line_id) setOpenLineId(failure.line_id)
    setLocalFailure(failure)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isPending || !idempotencyKey) return
    const formData = new FormData(event.currentTarget)
    if (!receivedAt.trim()) {
      failWith({
        ok: false,
        code: 'INVALID_LINE',
        field: 'received_at',
        message: 'Vui lòng chọn ngày nhập hàng.',
        retryable: false,
      })
      return
    }

    if (!lines.length) {
      failWith({
        ok: false,
        code: 'INVALID_LINE',
        message: 'Phiếu nhập phải có ít nhất 1 dòng hàng hóa.',
        retryable: false,
      })
      return
    }

    for (const line of lines) {
      if (line.mode === 'existing') {
        if (!line.material_id) {
          failWith({
            ok: false,
            code: 'INVALID_LINE',
            line_id: line.line_id,
            field: 'material_id',
            message: 'Vui lòng chọn hàng hóa ở dòng này hoặc chuyển sang Tạo hàng hóa mới.',
            retryable: false,
          })
          return
        }
      } else {
        if (!line.new_name.trim()) {
          failWith({
            ok: false,
            code: 'INVALID_LINE',
            line_id: line.line_id,
            field: 'new_material.name',
            message: 'Tên hàng hóa mới không được để trống.',
            retryable: false,
          })
          return
        }
        if (line.new_category_is_custom && !line.new_category.trim()) {
          failWith({
            ok: false,
            code: 'INVALID_LINE',
            line_id: line.line_id,
            field: 'new_material.category',
            message: 'Nhập tên nhóm mới hoặc chọn nhóm có sẵn.',
            retryable: false,
          })
          return
        }
        if (!line.purchase_unit.trim()) {
          failWith({
            ok: false,
            code: 'INVALID_LINE',
            line_id: line.line_id,
            field: 'purchase_unit',
            message: 'Chọn đơn vị mua trước khi chọn đơn vị lưu kho.',
            retryable: false,
          })
          return
        }
        if (!line.new_unit.trim()) {
          failWith({
            ok: false,
            code: 'INVALID_LINE',
            line_id: line.line_id,
            field: 'new_material.unit',
            message: 'Đơn vị lưu kho không được để trống.',
            retryable: false,
          })
          return
        }
        const thresholdNum = parseStrictDecimal(line.new_low_stock_threshold)
        if (!Number.isFinite(thresholdNum) || thresholdNum < 0) {
          failWith({
            ok: false,
            code: 'INVALID_LINE',
            line_id: line.line_id,
            field: 'new_material.low_stock_threshold',
            message: 'Ngưỡng cảnh báo của hàng hóa mới phải từ 0 trở lên.',
            retryable: false,
          })
          return
        }
      }

      if (!line.purchase_quantity.trim()) {
        failWith({
          ok: false,
          code: 'INVALID_LINE',
          line_id: line.line_id,
          field: 'purchase_quantity',
          message: 'Nhập số lượng mua (không bỏ trống).',
          retryable: false,
        })
        return
      }
      if (!line.purchase_unit.trim()) {
        failWith({
          ok: false,
          code: 'INVALID_LINE',
          line_id: line.line_id,
          field: 'purchase_unit',
          message: 'Nhập đơn vị mua.',
          retryable: false,
        })
        return
      }
      const stockUnit = line.mode === 'new'
        ? line.new_unit.trim()
        : activeMaterials.find((material) => material.id === line.material_id)?.unit ?? ''
      if (stockUnit && !canStoreInUnit(line.purchase_unit, stockUnit)) {
        failWith({
          ok: false,
          code: 'INVALID_LINE',
          line_id: line.line_id,
          field: line.mode === 'new' ? 'new_material.unit' : 'purchase_unit',
          message: 'Đơn vị lưu kho phải bằng hoặc nhỏ hơn đơn vị mua.',
          retryable: false,
        })
        return
      }
      if (!line.conversion_factor.trim()) {
        failWith({
          ok: false,
          code: 'INVALID_LINE',
          line_id: line.line_id,
          field: 'conversion_factor',
          message: 'Nhập số đơn vị lưu kho có trong 1 đơn vị mua.',
          retryable: false,
        })
        return
      }
      if (!line.unit_price_purchase.trim()) {
        failWith({
          ok: false,
          code: 'INVALID_LINE',
          line_id: line.line_id,
          field: 'unit_price_purchase',
          message: 'Nhập đơn giá mua (nhập 0 nếu không phát sinh tiền).',
          retryable: false,
        })
        return
      }
    }

    setLocalFailure(null)
    setIsPending(true)
    try {
      const result = await receiveGoodsAction(actionState, formData)
      setActionState(result)
      if (result.ok === false) {
        failWith(result)
      } else {
        setLocalFailure(null)
      }
      if (result.ok === true) onSuccess?.(result)
    } catch {
      const failure: ActionFailure = {
        ok: false,
        code: 'TEMPORARY',
        message: 'Không thể lưu lúc này. Thử lại với cùng mã gửi.',
        retryable: true,
      }
      setActionState(failure)
      setLocalFailure(failure)
    } finally {
      setIsPending(false)
    }
  }

  const activeError = localFailure ?? (actionState.ok === false ? actionState : null)

  useEffect(() => {
    if (!activeError) return
    const fieldKey = resolveFieldSelectorKey(activeError.field)
    if (!fieldKey) return
    requestAnimationFrame(() => {
      const selector = activeError.line_id
        ? `[data-line-field="${activeError.line_id}:${fieldKey}"]`
        : `[data-header-field="${fieldKey}"]`
      const target = formRef.current?.querySelector<HTMLElement>(selector)
      target?.focus()
    })
  }, [activeError])

  function updateLine(lineId: UUID, patch: Partial<DraftLine>) {
    setLines((current) => current.map((line) => (line.line_id === lineId ? { ...line, ...patch } : line)))
  }

  function applyModeReset(lineId: UUID, nextMode: LineMode) {
    // Reset mode-dependent fields when switching between existing and new material.
    updateLine(lineId, {
      mode: nextMode,
      material_id: '',
      new_name: '',
      new_sku: '',
      new_category: '',
      new_category_is_custom: false,
      new_unit: '',
      new_usage_mode: 'recipe',
      new_low_stock_threshold: '0',
      new_notes: '',
      purchase_quantity: '',
      purchase_unit: '',
      conversion_factor: '1',
      unit_price_purchase: '',
      waste_quantity_base: '0',
      waste_reason: '',
    })
    setLocalFailure(null)
  }

  function requestModeSwitch(line: DraftLine, lineIndex: number, targetMode: LineMode) {
    if (line.mode === targetMode) return
    const dirtyItems = getLineModeDirtyItems(line, activeMaterials, canReportDamage)
    if (dirtyItems.length > 0) {
      setPendingModeSwitch({
        lineId: line.line_id,
        lineIndex,
        targetMode,
        dirtyItems,
      })
      return
    }
    applyModeReset(line.line_id, targetMode)
  }

  function confirmPendingModeSwitch() {
    if (!pendingModeSwitch) return
    applyModeReset(pendingModeSwitch.lineId, pendingModeSwitch.targetMode)
    setOpenLineId(pendingModeSwitch.lineId)
    setPendingModeSwitch(null)
  }

  function handleSelectMaterial(lineId: UUID, nextMaterialId: string) {
    const chosen = activeMaterials.find((m) => m.id === nextMaterialId)
    // Reset dependent quantity/unit/conversion/price/damage fields on identity change.
    updateLine(lineId, {
      material_id: nextMaterialId,
      purchase_unit: chosen?.unit ?? '',
      conversion_factor: '1',
      purchase_quantity: '',
      unit_price_purchase: '',
      waste_quantity_base: '0',
      waste_reason: '',
    })
    setLocalFailure(null)
  }

  function handleAddLine() {
    const nextId = createClientUuid()
    setLines((current) => [...current, createEmptyLine(nextId)])
    setOpenLineId(nextId)
  }

  function handleRemoveLine(lineId: UUID) {
    setLines((current) => {
      const next = current.filter((row) => row.line_id !== lineId)
      if (openLineId === lineId) {
        setOpenLineId(next[0]?.line_id ?? null)
      }
      return next
    })
  }

  function findDuplicateSkuCandidate(lineId: UUID): MaterialRow | undefined {
    const targetLine = lines.find((line) => line.line_id === lineId)
    const normalized = normalizeSkuValue(targetLine?.new_sku)
    if (!normalized) return undefined
    return activeMaterials.find((m) => normalizeSkuValue(m.sku) === normalized)
  }

  function switchDuplicateSkuToExisting(lineId: UUID, existing: MaterialRow) {
    updateLine(lineId, {
      mode: 'existing',
      material_id: existing.id,
      purchase_unit: existing.unit,
      conversion_factor: '1',
      new_name: '',
      new_sku: '',
      new_category: '',
      new_category_is_custom: false,
      new_unit: '',
      new_notes: '',
    })
    setOpenLineId(lineId)
    setLocalFailure(null)
  }

  const serializedLines: ReceiptLineInput[] = useMemo(
    () =>
      lines.map((line) => ({
        line_id: line.line_id,
        ...(line.mode === 'existing'
          ? { material_id: line.material_id }
          : {
              new_material: {
                name: line.new_name.trim(),
                sku: normalizeSkuValue(line.new_sku),
                category: line.new_category.trim() || 'Khác',
                unit: line.new_unit.trim(),
                usage_mode: line.new_usage_mode,
                low_stock_threshold: normalizeDecimalInput(line.new_low_stock_threshold || '0'),
                notes: line.new_notes.trim() || null,
              },
            }),
        purchase_quantity: normalizeDecimalInput(line.purchase_quantity),
        purchase_unit: line.purchase_unit.trim(),
        conversion_factor: normalizeDecimalInput(line.conversion_factor),
        unit_price_purchase: normalizeDecimalInput(line.unit_price_purchase),
        waste_quantity_base: canReportDamage
          ? normalizeDecimalInput(line.waste_quantity_base.trim() || '0')
          : '0',
        waste_reason: canReportDamage ? line.waste_reason.trim() || null : null,
      })),
    [canReportDamage, lines],
  )

  const receiptTotalAmount = useMemo(
    () =>
      roundScale(
        lines.reduce((sum, line) => {
          const preview = computeReceiptLinePreview({
            purchase_quantity: line.purchase_quantity,
            conversion_factor: line.conversion_factor,
            unit_price_purchase: line.unit_price_purchase,
            waste_quantity_base: line.waste_quantity_base,
            canReportDamage,
          })
          return sum + preview.lineAmount
        }, 0),
        2,
      ),
    [canReportDamage, lines],
  )

  const duplicateSkuMatch =
    activeError?.code === 'DUPLICATE_SKU' && activeError.line_id
      ? findDuplicateSkuCandidate(activeError.line_id)
      : undefined

  return (
    <>
      <form className="grid gap-4" noValidate onSubmit={handleSubmit} ref={formRef}>
        <input name="idempotency_key" type="hidden" value={idempotencyKey} />
        <input name="return_to" type="hidden" value={returnTo} />
        <input name="lines" type="hidden" value={JSON.stringify(serializedLines)} />

        {targetValidation.warning ? (
          <div className="wb-alert wb-alert-warning" role="alert">
            <span style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <AlertCircle aria-hidden="true" size={16} style={{ marginTop: 2, flexShrink: 0 }} />
              <span>{targetValidation.warning}</span>
            </span>
          </div>
        ) : null}

        {activeError ? (
          <div className="wb-alert wb-alert-error" role="alert">
            <div style={{ display: 'grid', gap: 8, width: '100%' }}>
              <span style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontWeight: 600 }}>
                <ShieldAlert aria-hidden="true" size={16} style={{ marginTop: 2, flexShrink: 0 }} />
                <span>{formatCatalogError(activeError)}</span>
              </span>

              {activeError.code === 'DUPLICATE_SKU' && activeError.line_id && duplicateSkuMatch ? (
                <div>
                  <Button
                    onClick={() => switchDuplicateSkuToExisting(activeError.line_id!, duplicateSkuMatch)}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    <ArrowRightLeft aria-hidden="true" size={14} /> Chuyển dòng này sang dùng &ldquo;{duplicateSkuMatch.name}&rdquo; ({duplicateSkuMatch.sku})
                  </Button>
                </div>
              ) : null}

              {activeError.retryable || activeError.code === 'TEMPORARY' ? (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Button
                    disabled={isPending || isUploading}
                    onClick={() => formRef.current?.requestSubmit()}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    <RefreshCw aria-hidden="true" size={14} /> Thử gửi lại với cùng mã phiếu
                  </Button>
                </div>
              ) : null}

              {activeError.code === 'KEY_CONFLICT' ? (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Button
                    onClick={() => {
                      setIdempotencyKey(createClientUuid())
                      setLocalFailure(null)
                    }}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    <RefreshCw aria-hidden="true" size={14} /> Tạo mã gửi mới
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Header Info: Strictly equal 40px controls on the same row */}
        <div
          className="grid gap-3 rounded-xl border p-3.5"
          style={{ borderColor: 'var(--theme-border)', background: 'var(--theme-surface)' }}
        >
          <div className="grid gap-3 sm:grid-cols-[200px_minmax(0,1fr)] items-start">
            <div className="grid gap-1.5 min-w-0">
              <Label className={FIELD_LABEL_CLASS} htmlFor="receipt-received-at">
                Ngày nhập hàng
              </Label>
              <Input
                className={CONTROL_CLASS}
                data-header-field="received_at"
                id="receipt-received-at"
                name="received_at"
                onChange={(e) => setReceivedAt(e.target.value)}
                required
                type="date"
                value={receivedAt}
              />
            </div>
            <div className="grid gap-1.5 min-w-0">
              <Label className={FIELD_LABEL_CLASS} htmlFor="receipt-note">
                Ghi chú phiếu nhập
              </Label>
              <Input
                className={CONTROL_CLASS}
                id="receipt-note"
                name="note"
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ghi chú kiện hàng, thời gian giao hoặc tình trạng chung…"
                type="text"
                value={note}
              />
            </div>
          </div>

          <CatalogImageField
            entity="receipts"
            onDiscardMediaImage={onDiscardMediaImage}
            onPhotosChange={setPhotos}
            onUploadMediaFiles={onUploadMediaFiles}
            onUploadingChange={setIsUploading}
            photos={photos}
            required={false}
          />
        </div>

        {/* Lines Toolbar */}
        <div
          className="flex items-center justify-between gap-3 pt-1"
        >
          <div className="flex items-center gap-2">
            <div>
              <p className="wb-eyebrow" style={{ fontSize: 11 }}>
                CÁC DÒNG HÀNG HÓA
              </p>
              <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>Hàng hóa nhận về</h3>
            </div>
            <span
              className="rounded-full px-2.5 py-0.5 text-[11.5px] font-bold"
              style={{ background: 'var(--theme-primary-soft)', color: 'var(--theme-primary-link)' }}
            >
              {lines.length} dòng
            </span>
          </div>
          <Button onClick={handleAddLine} size="sm" type="button" variant="outline">
            <Plus aria-hidden="true" size={15} /> Thêm dòng
          </Button>
        </div>

        {/* Single-open Accordion Dropdown Lines */}
        <div className="grid gap-2.5">
          {lines.map((line, index) => {
            const isOpen = openLineId === line.line_id
            const selectedMaterial =
              line.mode === 'existing' ? activeMaterials.find((m) => m.id === line.material_id) : undefined
            const lineError = activeError?.line_id === line.line_id ? activeError : null
            const errorField = resolveFieldSelectorKey(lineError?.field)
            const stockUnit = line.mode === 'existing' ? selectedMaterial?.unit ?? '' : line.new_unit.trim()
            const needsConversion = Boolean(stockUnit && line.purchase_unit && stockUnit !== line.purchase_unit)
            const preview = computeReceiptLinePreview({
              purchase_quantity: line.purchase_quantity,
              conversion_factor: line.conversion_factor,
              unit_price_purchase: line.unit_price_purchase,
              waste_quantity_base: line.waste_quantity_base,
              canReportDamage,
            })
            const currentBalance = selectedMaterial ? selectedMaterial.quantity : 0
            const estimatedBalance = roundScale(currentBalance + preview.netDelta, 3)

            const summaryTitle = line.mode === 'existing'
              ? (selectedMaterial?.name ?? 'Chưa chọn hàng hóa…')
              : (line.new_name.trim() || 'Hàng hóa mới chưa đặt tên…')
            const isEmptyTitle =
              (line.mode === 'existing' && !selectedMaterial) ||
              (line.mode === 'new' && !line.new_name.trim())
            const summaryQty = line.purchase_quantity.trim()
              ? `${line.purchase_quantity.trim()} ${line.purchase_unit || stockUnit || ''}`.trim()
              : 'Chưa nhập SL'

            return (
              <fieldset
                className="m-0 rounded-xl border overflow-hidden transition-shadow"
                key={line.line_id}
                style={{
                  borderColor: lineError
                    ? 'var(--theme-danger)'
                    : isOpen
                      ? 'color-mix(in srgb, var(--theme-foreground), transparent 78%)'
                      : 'var(--theme-border)',
                  background: 'var(--theme-surface)',
                  boxShadow: isOpen ? '0 4px 16px rgb(48 40 39 / 6%)' : 'none',
                }}
              >
                <legend className="sr-only">Dòng nhập {index + 1}</legend>

                {/* Accordion Dropdown Trigger Row */}
                <div
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                  style={{
                    background: 'var(--theme-surface-muted)',
                    borderBottom: isOpen ? '1px solid var(--theme-border)' : '0',
                  }}
                >
                  <button
                    aria-expanded={isOpen}
                    aria-label={`Chi tiết dòng nhập ${index + 1}`}
                    className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left cursor-pointer"
                    onClick={() => setOpenLineId((current) => (current === line.line_id ? null : line.line_id))}
                    type="button"
                  >
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                      <span
                        className="grid size-6 shrink-0 place-items-center rounded-md border text-[11.5px] font-bold"
                        style={{
                          borderColor: 'var(--theme-border)',
                          background: 'var(--theme-surface)',
                          color: 'var(--theme-foreground-muted)',
                        }}
                      >
                        {index + 1}
                      </span>
                      <span
                        className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap"
                        style={{
                          background: line.mode === 'existing' ? 'var(--theme-success-soft)' : 'var(--theme-primary-soft)',
                          color: line.mode === 'existing' ? 'var(--ink-material)' : 'var(--theme-primary-link)',
                        }}
                      >
                        {line.mode === 'existing' ? 'Có sẵn' : 'Tạo mới'}
                      </span>
                      <span
                        className={`min-w-0 truncate text-[13.5px] ${isEmptyTitle ? 'italic font-medium' : 'font-semibold'}`}
                        style={{ color: isEmptyTitle ? 'var(--theme-foreground-muted)' : 'var(--theme-foreground)' }}
                      >
                        {summaryTitle}
                      </span>
                      {lineError ? (
                        <span
                          className="shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold"
                          style={{
                            background: 'color-mix(in srgb, var(--theme-danger), white 86%)',
                            color: 'var(--theme-danger-foreground)',
                          }}
                        >
                          Cần kiểm tra
                        </span>
                      ) : null}
                    </span>
                    <span className="flex shrink-0 items-center gap-2 text-xs">
                      <span className="hidden sm:inline" style={{ color: 'var(--theme-foreground-muted)' }}>
                        {summaryQty}
                      </span>
                      <span className="hidden sm:inline" style={{ color: 'var(--theme-border)' }}>
                        ·
                      </span>
                      <strong className="mono-num text-[13px]" style={{ color: 'var(--theme-primary-link)' }}>
                        {formatCurrency(preview.lineAmount)}
                      </strong>
                      <ChevronDown
                        aria-hidden="true"
                        className={`size-4 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
                        style={{ color: 'var(--theme-foreground-muted)' }}
                      />
                    </span>
                  </button>

                  {lines.length > 1 ? (
                    <Button
                      aria-label={`Xóa dòng ${index + 1}`}
                      onClick={() => handleRemoveLine(line.line_id)}
                      size="icon-sm"
                      type="button"
                      variant="ghost"
                    >
                      <Trash2 aria-hidden="true" size={14} />
                    </Button>
                  ) : null}
                </div>

                {/* Accordion Body */}
                <div className={isOpen ? 'grid gap-3.5 p-3.5 bg-white' : 'hidden'}>
                  {/* Underline Tabs Mode Switch */}
                  <div
                    className="flex items-center justify-between gap-3 flex-wrap border-b"
                    style={{ borderColor: 'var(--theme-border)' }}
                  >
                    <div
                      aria-label={`Chọn cách nhập dòng ${index + 1}`}
                      className="flex items-center gap-5"
                      role="group"
                    >
                      <button
                        aria-pressed={line.mode === 'existing'}
                        className="-mb-px border-b-2 pb-2 pt-0.5 text-[13px] font-semibold cursor-pointer transition-colors"
                        onClick={() => requestModeSwitch(line, index, 'existing')}
                        style={{
                          borderColor: line.mode === 'existing' ? 'var(--theme-success)' : 'transparent',
                          color: line.mode === 'existing' ? 'var(--ink-material)' : 'var(--theme-foreground-muted)',
                        }}
                        type="button"
                      >
                        Hàng hóa có sẵn
                      </button>
                      <button
                        aria-pressed={line.mode === 'new'}
                        className="-mb-px border-b-2 pb-2 pt-0.5 text-[13px] font-semibold cursor-pointer transition-colors"
                        onClick={() => requestModeSwitch(line, index, 'new')}
                        style={{
                          borderColor: line.mode === 'new' ? 'var(--theme-primary-link)' : 'transparent',
                          color: line.mode === 'new' ? 'var(--theme-primary-link)' : 'var(--theme-foreground-muted)',
                        }}
                        type="button"
                      >
                        Tạo hàng hóa mới
                      </button>
                    </div>
                    <span className="pb-2 text-[11.5px]" style={{ color: 'var(--theme-foreground-muted)' }}>
                      {line.mode === 'existing' ? 'Chọn vật tư đang theo dõi trong kho' : 'Tạo danh mục mới & nhập kho ngay'}
                    </span>
                  </div>

                  {lineError ? (
                    <p className="text-xs font-semibold m-0" role="status" style={{ color: 'var(--theme-danger-foreground)' }}>
                      {formatCatalogError(lineError)}
                    </p>
                  ) : null}

                  {/* Identity Section */}
                  {line.mode === 'existing' ? (
                    <div className="grid gap-1.5 min-w-0">
                      <Label className={FIELD_LABEL_CLASS} htmlFor={`rx-mat-${line.line_id}`}>
                        Hàng hóa có sẵn
                      </Label>
                      <Select
                        onValueChange={(val) => handleSelectMaterial(line.line_id, val)}
                        value={line.material_id}
                      >
                        <SelectTrigger
                          aria-invalid={errorField === 'material_id' ? true : undefined}
                          aria-label={`Hàng hóa dòng ${index + 1}`}
                          className={`${CONTROL_CLASS} w-full`}
                          data-line-field={`${line.line_id}:material_id`}
                          id={`rx-mat-${line.line_id}`}
                        >
                          <SelectValue placeholder="Chưa chọn hàng hóa…" />
                        </SelectTrigger>
                        <SelectContent>
                          {activeMaterials.map((mat) => (
                            <SelectItem key={mat.id} value={mat.id}>
                              {mat.name} ({mat.sku ?? mat.unit}) · tồn {formatQuantity(mat.quantity)} {mat.unit}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {!activeMaterials.length ? (
                        <small className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                          Chưa có hàng hóa nào đang theo dõi — chọn &ldquo;Tạo hàng hóa mới&rdquo; để tạo trực tiếp trên dòng này.
                        </small>
                      ) : null}
                    </div>
                  ) : (
                    <div className="grid gap-3">
                      {/* Row 1: Name (2 cols) + SKU (1 col) */}
                      <div className="grid gap-3 sm:grid-cols-3 items-start">
                        <div className="grid gap-1.5 min-w-0 sm:col-span-2">
                          <Label className={FIELD_LABEL_CLASS} htmlFor={`rx-new-name-${line.line_id}`}>
                            Tên hàng hóa mới
                          </Label>
                          <Input
                            aria-invalid={errorField === 'new_material.name' ? true : undefined}
                            className={CONTROL_CLASS}
                            data-line-field={`${line.line_id}:new_material.name`}
                            id={`rx-new-name-${line.line_id}`}
                            onChange={(e) => updateLine(line.line_id, { new_name: e.target.value })}
                            placeholder="Ví dụ: Giấy gói kraft"
                            value={line.new_name}
                          />
                        </div>
                        <div className="grid gap-1.5 min-w-0">
                          <Label className={FIELD_LABEL_CLASS} htmlFor={`rx-new-sku-${line.line_id}`}>
                            Mã SKU (tùy chọn)
                          </Label>
                          <Input
                            aria-invalid={errorField === 'new_material.sku' ? true : undefined}
                            className={CONTROL_CLASS}
                            data-line-field={`${line.line_id}:new_material.sku`}
                            id={`rx-new-sku-${line.line_id}`}
                            onChange={(e) => updateLine(line.line_id, { new_sku: e.target.value })}
                            placeholder="Ví dụ: M-WRAP"
                            value={line.new_sku}
                          />
                        </div>
                      </div>

                      {/* Row 2: Category + Usage mode + Low stock threshold (All exact 40px height) */}
                      <div className="grid gap-3 sm:grid-cols-3 items-start">
                        <div className="grid gap-1.5 min-w-0">
                          <Label className={FIELD_LABEL_CLASS} htmlFor={`rx-new-cat-${line.line_id}`}>
                            Nhóm
                          </Label>
                          {line.new_category_is_custom ? (
                            <div className="flex items-center gap-1.5 h-10">
                              <Input
                                aria-invalid={errorField === 'new_material.category' ? true : undefined}
                                autoFocus
                                className={`${CONTROL_CLASS} min-w-0 flex-1`}
                                data-line-field={`${line.line_id}:new_material.category`}
                                id={`rx-new-cat-${line.line_id}`}
                                onChange={(e) => updateLine(line.line_id, { new_category: e.target.value })}
                                placeholder="Ví dụ: Hoa giả"
                                value={line.new_category}
                              />
                              <Button
                                className="h-10 shrink-0"
                                onClick={() => updateLine(line.line_id, { new_category: '', new_category_is_custom: false })}
                                type="button"
                                variant="outline"
                              >
                                Hủy
                              </Button>
                            </div>
                          ) : (
                            <Select
                              onValueChange={(value) => updateLine(line.line_id, value === CREATE_CATEGORY_OPTION
                                ? { new_category: '', new_category_is_custom: true }
                                : { new_category: value, new_category_is_custom: false })}
                              value={line.new_category}
                            >
                              <SelectTrigger
                                className={`${CONTROL_CLASS} w-full`}
                                data-line-field={`${line.line_id}:new_material.category`}
                                id={`rx-new-cat-${line.line_id}`}
                              >
                                <SelectValue placeholder="Chọn nhóm" />
                              </SelectTrigger>
                              <SelectContent>
                                {materialCategoryOptions(categoryOptions, line.new_category).map((category) => (
                                  <SelectItem key={category} value={category}>{category}</SelectItem>
                                ))}
                                <SelectItem value={CREATE_CATEGORY_OPTION}>+ Tạo nhóm mới</SelectItem>
                              </SelectContent>
                            </Select>
                          )}
                        </div>

                        <div className="grid gap-1.5 min-w-0">
                          <Label className={FIELD_LABEL_CLASS} htmlFor={`rx-new-mode-${line.line_id}`}>
                            Cách dùng
                          </Label>
                          <Select
                            onValueChange={(val) => updateLine(line.line_id, { new_usage_mode: val as MaterialUsageMode })}
                            value={line.new_usage_mode}
                          >
                            <SelectTrigger className={`${CONTROL_CLASS} w-full`} id={`rx-new-mode-${line.line_id}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="recipe">Theo công thức</SelectItem>
                              <SelectItem value="flexible">Phụ kiện, vật tư dùng thêm</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="grid gap-1.5 min-w-0">
                          <Label className={FIELD_LABEL_CLASS} htmlFor={`rx-new-threshold-${line.line_id}`}>
                            Ngưỡng cảnh báo
                          </Label>
                          <Input
                            aria-invalid={errorField === 'new_material.low_stock_threshold' ? true : undefined}
                            className={`${CONTROL_CLASS} mono-num`}
                            data-line-field={`${line.line_id}:new_material.low_stock_threshold`}
                            id={`rx-new-threshold-${line.line_id}`}
                            inputMode="decimal"
                            onChange={(e) => updateLine(line.line_id, { new_low_stock_threshold: e.target.value })}
                            placeholder="0"
                            value={line.new_low_stock_threshold}
                          />
                        </div>
                      </div>

                      {line.new_category_is_custom ? (
                        <small className="text-xs -mt-1.5" style={{ color: 'var(--theme-foreground-muted)' }}>
                          Nhóm mới sẽ xuất hiện sau khi lưu hàng hóa.
                        </small>
                      ) : null}
                    </div>
                  )}

                  {/* Row 3: Quantity + Purchase unit + Stock unit + Purchase price (Strictly 4 equal 40px columns) */}
                  <div className="grid gap-3 sm:grid-cols-4 items-start">
                    <div className="grid gap-1.5 min-w-0">
                      <Label className={FIELD_LABEL_CLASS} htmlFor={`rx-qty-${line.line_id}`}>
                        Số lượng nhập
                      </Label>
                      <Input
                        aria-invalid={errorField === 'purchase_quantity' ? true : undefined}
                        className={`${CONTROL_CLASS} mono-num`}
                        data-line-field={`${line.line_id}:purchase_quantity`}
                        id={`rx-qty-${line.line_id}`}
                        inputMode="decimal"
                        onChange={(e) => updateLine(line.line_id, { purchase_quantity: e.target.value })}
                        placeholder="Ví dụ: 2"
                        value={line.purchase_quantity}
                      />
                    </div>

                    <div className="grid gap-1.5 min-w-0">
                      <Label className={FIELD_LABEL_CLASS} htmlFor={`rx-punit-${line.line_id}`}>
                        Đơn vị mua
                      </Label>
                      <Select
                        onValueChange={(value) => updateLine(line.line_id, {
                          purchase_unit: value,
                          new_unit: line.mode === 'new' && line.new_unit && !canStoreInUnit(value, line.new_unit) ? '' : line.new_unit,
                          conversion_factor: value === stockUnit ? '1' : '',
                        })}
                        value={line.purchase_unit}
                      >
                        <SelectTrigger
                          aria-invalid={errorField === 'purchase_unit' ? true : undefined}
                          className={`${CONTROL_CLASS} w-full`}
                          data-line-field={`${line.line_id}:purchase_unit`}
                          id={`rx-punit-${line.line_id}`}
                        >
                          <SelectValue placeholder="Chọn đơn vị" />
                        </SelectTrigger>
                        <SelectContent>
                          {(line.mode === 'existing' && stockUnit
                            ? purchaseUnitsForStock(stockUnit)
                            : materialUnitOptions(line.purchase_unit)
                          ).map((unit) => (
                            <SelectItem key={unit} value={unit}>{unit}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="grid gap-1.5 min-w-0">
                      <Label
                        className={FIELD_LABEL_CLASS}
                        htmlFor={line.mode === 'new' ? `rx-new-unit-${line.line_id}` : undefined}
                      >
                        Đơn vị lưu kho
                      </Label>
                      {line.mode === 'existing' ? (
                        <div
                          className="flex h-10 min-h-10 items-center justify-between gap-2 rounded-lg border px-2.5 text-sm font-semibold"
                          style={{
                            borderColor: 'var(--theme-border)',
                            background: 'var(--theme-surface-muted)',
                            color: 'var(--theme-foreground)',
                          }}
                        >
                          <span className="truncate">{stockUnit || '—'}</span>
                          <span
                            className="shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-semibold"
                            style={{ background: 'var(--theme-success-soft)', color: 'var(--ink-material)' }}
                          >
                            Theo kho
                          </span>
                        </div>
                      ) : (
                        <Select
                          aria-invalid={errorField === 'new_material.unit' ? true : undefined}
                          disabled={!line.purchase_unit}
                          onValueChange={(nextUnit) => {
                            updateLine(line.line_id, {
                              new_unit: nextUnit,
                              conversion_factor: line.purchase_unit === nextUnit ? '1' : '',
                            })
                          }}
                          value={line.new_unit}
                        >
                          <SelectTrigger
                            className={`${CONTROL_CLASS} w-full`}
                            data-line-field={`${line.line_id}:new_material.unit`}
                            id={`rx-new-unit-${line.line_id}`}
                          >
                            <SelectValue placeholder={line.purchase_unit ? 'Chọn đơn vị' : 'Chọn ĐV mua trước'} />
                          </SelectTrigger>
                          <SelectContent>
                            {stockUnitsForPurchase(line.purchase_unit).map((unit) => (
                              <SelectItem key={unit} value={unit}>{unit}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </div>

                    <div className="grid gap-1.5 min-w-0">
                      <Label className={FIELD_LABEL_CLASS} htmlFor={`rx-price-${line.line_id}`}>
                        Đơn giá mua (đ)
                      </Label>
                      <Input
                        aria-invalid={errorField === 'unit_price_purchase' ? true : undefined}
                        className={`${CONTROL_CLASS} mono-num`}
                        data-line-field={`${line.line_id}:unit_price_purchase`}
                        id={`rx-price-${line.line_id}`}
                        inputMode="decimal"
                        onChange={(e) => updateLine(line.line_id, { unit_price_purchase: e.target.value })}
                        placeholder="40000"
                        value={line.unit_price_purchase}
                      />
                    </div>
                  </div>

                  {/* Row 4: Conversion InputGroup + Damage fields (All exact 40px height) */}
                  {needsConversion || canReportDamage ? (
                    <div
                      className={`grid gap-3 items-start ${canReportDamage ? 'sm:grid-cols-3' : 'sm:grid-cols-1'}`}
                    >
                      {needsConversion ? (
                        <div className="grid gap-1.5 min-w-0">
                          <Label className={FIELD_LABEL_CLASS} htmlFor={`rx-factor-${line.line_id}`}>
                            Quy cách mua
                          </Label>
                          <InputGroup className="h-10 min-h-10 bg-white">
                            <InputGroupAddon
                              align="inline-start"
                              className="h-full border-r px-2.5 text-xs font-semibold whitespace-nowrap"
                              style={{
                                background: 'var(--theme-surface-muted)',
                                borderColor: 'var(--theme-border)',
                                color: 'var(--theme-foreground-muted)',
                              }}
                            >
                              1 {line.purchase_unit} =
                            </InputGroupAddon>
                            <InputGroupInput
                              aria-invalid={errorField === 'conversion_factor' ? true : undefined}
                              aria-label="Hệ số quy đổi"
                              className="h-full min-h-0 px-2 text-center mono-num"
                              data-line-field={`${line.line_id}:conversion_factor`}
                              id={`rx-factor-${line.line_id}`}
                              inputMode="decimal"
                              onChange={(e) => updateLine(line.line_id, { conversion_factor: e.target.value })}
                              placeholder="Nhập số"
                              value={line.conversion_factor}
                            />
                            <InputGroupAddon
                              align="inline-end"
                              className="h-full border-l px-2.5 text-xs font-semibold whitespace-nowrap"
                              style={{
                                background: 'var(--theme-surface-muted)',
                                borderColor: 'var(--theme-border)',
                                color: 'var(--theme-foreground-muted)',
                              }}
                            >
                              {stockUnit}
                            </InputGroupAddon>
                          </InputGroup>
                        </div>
                      ) : canReportDamage ? (
                        <div className="grid gap-1.5 min-w-0">
                          <span className={FIELD_LABEL_CLASS}>Quy cách mua</span>
                          <div
                            className="flex h-10 min-h-10 items-center rounded-lg border px-2.5 text-xs font-medium"
                            style={{
                              borderColor: 'var(--theme-border)',
                              background: 'var(--theme-surface-muted)',
                              color: 'var(--theme-foreground-muted)',
                            }}
                          >
                            Không cần quy đổi (1 : 1)
                          </div>
                        </div>
                      ) : null}

                      {canReportDamage ? (
                        <>
                          <div className="grid gap-1.5 min-w-0">
                            <Label className={FIELD_LABEL_CLASS} htmlFor={`rx-waste-${line.line_id}`}>
                              Hao hụt khi nhận ({stockUnit || 'đơn vị tồn'})
                            </Label>
                            <Input
                              aria-invalid={errorField === 'waste_quantity_base' ? true : undefined}
                              className={`${CONTROL_CLASS} mono-num`}
                              data-line-field={`${line.line_id}:waste_quantity_base`}
                              id={`rx-waste-${line.line_id}`}
                              inputMode="decimal"
                              onChange={(e) => updateLine(line.line_id, { waste_quantity_base: e.target.value })}
                              value={line.waste_quantity_base}
                            />
                          </div>
                          <div className="grid gap-1.5 min-w-0">
                            <Label className={FIELD_LABEL_CLASS} htmlFor={`rx-wreason-${line.line_id}`}>
                              Lý do hao hụt
                            </Label>
                            <Input
                              aria-invalid={errorField === 'waste_reason' ? true : undefined}
                              className={CONTROL_CLASS}
                              data-line-field={`${line.line_id}:waste_reason`}
                              id={`rx-wreason-${line.line_id}`}
                              onChange={(e) => updateLine(line.line_id, { waste_reason: e.target.value })}
                              placeholder="Bắt buộc nếu số lượng hao hụt > 0"
                              value={line.waste_reason}
                            />
                          </div>
                        </>
                      ) : null}
                    </div>
                  ) : null}

                  {!canReportDamage ? (
                    <p className="text-xs m-0" style={{ color: 'var(--theme-foreground-muted)' }}>
                      Nhân viên không tự ghi hao hụt; nếu hàng hỏng khi giao, ghi vào ghi chú phiếu để chủ tiệm xử lý.
                    </p>
                  ) : null}

                  {line.mode === 'new' ? (
                    <div className="grid gap-1.5 min-w-0">
                      <Label className={FIELD_LABEL_CLASS} htmlFor={`rx-new-notes-${line.line_id}`}>
                        Ghi chú hàng hóa (tùy chọn)
                      </Label>
                      <Textarea
                        className="min-h-16 bg-white"
                        id={`rx-new-notes-${line.line_id}`}
                        onChange={(e) => updateLine(line.line_id, { new_notes: e.target.value })}
                        placeholder="Quy cách đóng gói hoặc ghi chú…"
                        rows={2}
                        value={line.new_notes}
                      />
                    </div>
                  ) : null}

                  {/* Unified Live Estimate Strip */}
                  <div
                    aria-label={`Ước tính dòng ${index + 1}`}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs border"
                    style={{
                      borderColor: 'var(--theme-border)',
                      background: 'var(--theme-surface-muted)',
                    }}
                  >
                    <span>
                      Đơn vị kho: <strong className="mono-num">{stockUnit || '—'}</strong>
                    </span>
                    <span>
                      Tồn hiện tại:{' '}
                      <strong className="mono-num">
                        {formatQuantity(currentBalance)} {stockUnit || ''}
                      </strong>
                    </span>
                    <span>
                      Quy đổi:{' '}
                      <strong className="mono-num">
                        {formatQuantity(preview.grossBase)} {stockUnit || ''}
                      </strong>
                    </span>
                    <span>
                      Thay đổi ròng:{' '}
                      <strong className="mono-num">
                        {preview.netDelta >= 0 ? '+' : ''}
                        {formatQuantity(preview.netDelta)} {stockUnit || ''}
                      </strong>
                    </span>
                    <span>
                      Dự kiến sau nhập:{' '}
                      <strong className="mono-num" style={{ color: 'var(--ink-material)' }}>
                        {formatQuantity(estimatedBalance)} {stockUnit || ''}
                      </strong>
                    </span>
                    <span>
                      Thành tiền:{' '}
                      <strong className="mono-num" style={{ color: 'var(--theme-primary-link)' }}>
                        {formatCurrency(preview.lineAmount)}
                      </strong>
                    </span>
                  </div>
                  {preview.roundsConversionToZero ? (
                    <p className="text-xs m-0" role="status" style={{ color: 'var(--theme-danger-foreground)' }}>
                      Số lượng quy đổi làm tròn về 0 — tăng số lượng hoặc hệ số quy đổi.
                    </p>
                  ) : null}
                </div>
              </fieldset>
            )
          })}
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-between gap-3 pt-3 border-t flex-wrap"
          style={{ borderColor: 'var(--theme-border)' }}
        >
          <div className="text-sm">
            Tổng tiền phiếu:{' '}
            <strong className="mono-num" style={{ color: 'var(--theme-primary-link)' }}>
              {formatCurrency(receiptTotalAmount)}
            </strong>
          </div>
          <div className="flex items-center gap-2 ml-auto">
            {onCancel ? (
              <Button
                disabled={isPending}
                onClick={() => {
                  if (onDiscardMediaImage && photos.length) {
                    void Promise.all(
                      photos.filter((p) => isR2MediaImageKey(p.path)).map((p) => onDiscardMediaImage(p.path)),
                    )
                  }
                  onCancel()
                }}
                type="button"
                variant="outline"
              >
                Hủy
              </Button>
            ) : null}
            <Button disabled={!idempotencyKey || isPending || isUploading} type="submit">
              {isPending ? 'Đang ghi nhận…' : isUploading ? 'Đang tải ảnh…' : 'Ghi nhận nhập kho'}
            </Button>
          </div>
        </div>
      </form>

      <AlertDialog
        onOpenChange={(open) => {
          if (!open) setPendingModeSwitch(null)
        }}
        open={Boolean(pendingModeSwitch)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia
              style={{
                background: 'var(--surface-warning)',
                color: 'var(--ink-warning)',
              }}
            >
              <AlertTriangle aria-hidden="true" />
            </AlertDialogMedia>
            <AlertDialogTitle>Bạn có chắc chắn chuyển không?</AlertDialogTitle>
            <AlertDialogDescription>
              Dòng nhập {(pendingModeSwitch?.lineIndex ?? 0) + 1} đang có dữ liệu đã nhập. Chuyển sang{' '}
              <strong>
                {pendingModeSwitch?.targetMode === 'new' ? 'Tạo hàng hóa mới' : 'Hàng hóa có sẵn'}
              </strong>{' '}
              sẽ đặt lại toàn bộ các trường của chế độ hiện tại.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div
            className="rounded-lg border p-3 text-xs grid gap-1"
            style={{
              borderColor: 'var(--theme-border)',
              background: 'var(--theme-surface-muted)',
            }}
          >
            <strong style={{ color: 'var(--theme-danger-foreground)' }}>
              Lưu ý: Giá trị nhập sẽ bị xóa
            </strong>
            <span style={{ color: 'var(--theme-foreground)' }}>
              {pendingModeSwitch?.dirtyItems.join(' · ')}
            </span>
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel type="button">Hủy bỏ</AlertDialogCancel>
            <AlertDialogAction onClick={confirmPendingModeSwitch} type="button" variant="destructive">
              Tiếp tục
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
