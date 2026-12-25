'use client'

import { useActionState, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  formatCatalogError,
  normalizeDecimalInput,
  parseStrictDecimal,
  roundScale,
} from '@/lib/client/catalog-errors'
import { buildProductionDraftFromDefaults } from '@/lib/client/production-scaling'
import { createUUID } from '@/lib/client/uuid'
import type {
  ActionFailure,
  CatalogActions,
  MaterialRow,
  MutationResult,
  ProductRow,
  ProductionDefaults,
  UUID,
} from '@/lib/domain/catalog-contract'
import { createProductionBatchFormSchema } from '@/lib/domain/production-validation'

type MakeResult = MutationResult<{ id: UUID }> | null

export function QuickAddQuantityPopover({
  product,
  materials,
  productionDefaults,
  addProductAction,
  open,
  onOpenChange,
  onSuccess,
  onOpenManualSheet,
  children,
}: {
  product: ProductRow
  materials: MaterialRow[]
  productionDefaults: ProductionDefaults
  addProductAction: CatalogActions['addProduct']
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: (addedQuantity: number) => void
  onOpenManualSheet: (productId: UUID) => void
  children: ReactNode
}) {
  const [openNonce, setOpenNonce] = useState(0)
  const [isPending, setIsPending] = useState(false)

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && isPending) return
    if (nextOpen) setOpenNonce((n) => n + 1)
    onOpenChange(nextOpen)
  }

  return (
    <Popover onOpenChange={handleOpenChange} open={open}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={`Thêm số lượng ${product.name}`}
        className="w-72 p-3.5"
        onEscapeKeyDown={(event) => {
          if (isPending) event.preventDefault()
        }}
        onInteractOutside={(event) => {
          if (isPending) event.preventDefault()
        }}
        side="top"
        sideOffset={8}
      >
        {open ? (
          <QuickAddQuantityForm
            addProductAction={addProductAction}
            key={`${product.id}-${openNonce}`}
            materials={materials}
            onClose={() => handleOpenChange(false)}
            onOpenManualSheet={() => {
              onOpenChange(false)
              onOpenManualSheet(product.id)
            }}
            onPendingChange={setIsPending}
            onSuccess={onSuccess}
            product={product}
            productionDefaults={productionDefaults}
          />
        ) : null}
      </PopoverContent>
    </Popover>
  )
}

function QuickAddQuantityForm({
  product,
  materials,
  productionDefaults,
  addProductAction,
  onClose,
  onPendingChange,
  onSuccess,
  onOpenManualSheet,
}: {
  product: ProductRow
  materials: MaterialRow[]
  productionDefaults: ProductionDefaults
  addProductAction: CatalogActions['addProduct']
  onClose: () => void
  onPendingChange: (pending: boolean) => void
  onSuccess: (addedQuantity: number) => void
  onOpenManualSheet: () => void
}) {
  const recipeMaterials = useMemo(
    () => materials.filter((m) => m.is_active && m.usage_mode === 'recipe'),
    [materials],
  )

  const draft = useMemo(
    () => buildProductionDraftFromDefaults(product.id, '1', productionDefaults, recipeMaterials, materials),
    [materials, product.id, productionDefaults, recipeMaterials],
  )

  const activeRates = useMemo(
    () => draft.inputs.filter((row) => Boolean(row.material_id) && row.quantity_per_output > 0),
    [draft.inputs],
  )

  const [quantity, setQuantity] = useState('1')
  const [idempotencyKey, setIdempotencyKey] = useState<UUID>(() => createUUID())
  const [localFailure, setLocalFailure] = useState<ActionFailure | null>(null)
  const handledRef = useRef<string | null>(null)
  const submittedQtyRef = useRef<number>(1)

  const parsedQty = parseStrictDecimal(quantity)
  const isValidPositiveDecimal = /^\d+(?:\.\d{1,3})?$/.test(quantity.trim())
    && Number.isFinite(parsedQty)
    && parsedQty > 0

  const serializedInputs = useMemo(
    () =>
      isValidPositiveDecimal
        ? activeRates.map((row) => ({
            material_id: row.material_id,
            quantity_used: roundScale(row.quantity_per_output * parsedQty, 3),
          }))
        : [],
    [activeRates, isValidPositiveDecimal, parsedQty],
  )

  const [actionState, formAction, isPending] = useActionState<MakeResult, FormData>(
    async (_prev, formData) => {
      setLocalFailure(null)

      if (!isValidPositiveDecimal) {
        const err: ActionFailure = {
          ok: false,
          code: 'INVALID_LINE',
          field: 'output_quantity',
          message: 'Nhập số lượng lớn hơn 0 (tối đa 3 chữ số thập phân).',
          retryable: false,
        }
        setLocalFailure(err)
        return err
      }

      if (serializedInputs.some((row) => row.quantity_used <= 0)) {
        const err: ActionFailure = {
          ok: false,
          code: 'INVALID_LINE',
          field: 'output_quantity',
          message: 'Lượng hàng hóa quy đổi về 0 — tăng số lượng sản phẩm.',
          retryable: false,
        }
        setLocalFailure(err)
        return err
      }

      const validated = createProductionBatchFormSchema().safeParse(Object.fromEntries(formData.entries()))
      if (!validated.success) {
        const issue = validated.error.issues[0]
        const err: ActionFailure = {
          ok: false,
          code: 'INVALID_LINE',
          field: issue?.path.join('.') || undefined,
          message: issue?.message ?? 'Thông tin sản xuất chưa hợp lệ.',
          retryable: false,
        }
        setLocalFailure(err)
        return err
      }

      submittedQtyRef.current = parsedQty
      const res = await addProductAction(formData)
      if (!res.ok) setLocalFailure(res)
      return res
    },
    null,
  )

  useEffect(() => {
    onPendingChange(isPending)
    return () => onPendingChange(false)
  }, [isPending, onPendingChange])

  useEffect(() => {
    if (actionState?.ok && handledRef.current !== actionState.data.id) {
      handledRef.current = actionState.data.id
      onSuccess(submittedQtyRef.current)
    }
  }, [actionState, onSuccess])

  const activeError = localFailure ?? (actionState && !actionState.ok ? actionState : null)
  const inputId = `quick-add-qty-${product.id}`

  if (!activeRates.length) {
    return (
      <div className="grid gap-2.5">
        <div className="grid gap-0.5">
          <strong className="text-xs font-bold truncate">{product.name}</strong>
          <p className="text-xs m-0" style={{ color: 'var(--theme-foreground-muted)' }}>
            Sản phẩm chưa có công thức hoặc lần làm gần nhất để tự trừ hàng hóa.
          </p>
        </div>
        <div className="flex items-center justify-end gap-2">
          <Button onClick={onClose} size="sm" type="button" variant="outline">
            Đóng
          </Button>
          <Button onClick={onOpenManualSheet} size="sm" type="button">
            Chọn nguyên liệu
          </Button>
        </div>
      </div>
    )
  }

  return (
    <form action={formAction} className="grid gap-2.5" noValidate>
      <input name="production_mode" type="hidden" value="add" />
      <input name="idempotency_key" type="hidden" value={idempotencyKey} />
      <input name="output_product_id" type="hidden" value={product.id} />
      <input name="accessory_cost" type="hidden" value="0" />
      <input name="note" type="hidden" value="" />
      <input name="inputs" type="hidden" value={JSON.stringify(serializedInputs)} />

      <div className="grid gap-1">
        <Label className="text-xs font-semibold" htmlFor={inputId}>
          Số lượng mong muốn ({product.unit})
        </Label>
        <Input
          aria-invalid={activeError?.field === 'output_quantity' || undefined}
          autoFocus
          className="h-9 bg-white"
          id={inputId}
          inputMode="decimal"
          name="output_quantity"
          onChange={(event) => {
            setQuantity(normalizeDecimalInput(event.target.value))
            if (localFailure) setLocalFailure(null)
          }}
          onFocus={(event) => event.currentTarget.select()}
          placeholder="Nhập số lượng…"
          required
          value={quantity}
        />
        <span className="text-[11px]" style={{ color: 'var(--theme-foreground-muted)' }}>
          {draft.source === 'latest'
            ? 'Số lượng hàng hóa tự cập nhật theo lần làm gần nhất.'
            : 'Số lượng hàng hóa tự cập nhật theo công thức.'}
        </span>
      </div>

      {draft.incomplete ? (
        <p className="m-0 text-[11px] flex items-start gap-1.5" style={{ color: 'var(--ink-warning)' }}>
          <AlertCircle aria-hidden="true" className="shrink-0 mt-0.5" size={12} />
          <span>Một số nguyên liệu cũ đã ngừng dùng; chỉ trừ nguyên liệu còn hoạt động.</span>
        </p>
      ) : null}

      {activeError ? (
        <div className="wb-alert wb-alert-error text-xs p-2 grid gap-1.5" role="alert">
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
      ) : null}

      <div className="flex items-center justify-end gap-2">
        <Button disabled={isPending} onClick={onClose} size="sm" type="button" variant="outline">
          Hủy
        </Button>
        <Button disabled={isPending} size="sm" type="submit">
          {isPending ? 'Đang cập nhật…' : 'Xác nhận'}
        </Button>
      </div>
    </form>
  )
}
