'use client'

import { createUUID } from '@/lib/client/uuid'
import { useActionState, useEffect, useMemo, useRef, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatCatalogError, normalizeDecimalInput, parseStrictDecimal, roundScale } from '@/lib/client/catalog-errors'
import type { ActionFailure, CatalogActions, MaterialRow, MutationResult, ProductRow, RecipeSummary, UUID } from '@/lib/domain/catalog-contract'
import { formatQuantity } from '@/lib/domain/format'

type RecipeDraftLine = {
  line_id: string
  material_id: string
  batch_quantity: string
}

type SaveRecipeResult = MutationResult<{ id: UUID }> | null

export function RecipeEditorForm({
  products,
  materials,
  initialRecipe,
  initialOutputId,
  saveProductRecipeAction,
  onSuccess,
  onCancel,
}: {
  products: ProductRow[]
  materials: MaterialRow[]
  initialRecipe?: RecipeSummary
  initialOutputId?: UUID
  saveProductRecipeAction: CatalogActions['saveProductRecipe']
  onSuccess?: () => void
  onCancel?: () => void
}) {
  const activeProducts = useMemo(() => products.filter((p) => p.is_active), [products])
  const recipeMaterials = useMemo(
    () => materials.filter((m) => m.is_active && m.usage_mode === 'recipe'),
    [materials],
  )

  const [outputId, setOutputId] = useState<string>(
    initialRecipe?.output_product_id ??
      (initialOutputId && activeProducts.some((p) => p.id === initialOutputId) ? initialOutputId : ''),
  )
  const [outputQuantity, setOutputQuantity] = useState<string>(
    initialRecipe ? String(initialRecipe.output_quantity) : '1',
  )
  const [lines, setLines] = useState<RecipeDraftLine[]>(() => {
    if (initialRecipe?.inputs.length) {
      return initialRecipe.inputs.map((inp) => ({
        line_id: createUUID(),
        material_id: inp.material_id ?? '',
        batch_quantity: String(roundScale(inp.quantity_per_output * initialRecipe.output_quantity, 3)),
      }))
    }
    return [{ line_id: createUUID(), material_id: '', batch_quantity: '' }]
  })

  const handledRef = useRef<string | null>(null)
  const [localFailure, setLocalFailure] = useState<ActionFailure | null>(null)

  const [actionState, formAction, isPending] = useActionState<SaveRecipeResult, FormData>(
    async (_prev, formData) => {
      if (!outputId) {
        const err: ActionFailure = {
          ok: false,
          code: 'INVALID_LINE',
          message: 'Vui lòng chọn sản phẩm thành phẩm.',
          retryable: false,
        }
        setLocalFailure(err)
        return err
      }
      const batchQty = parseStrictDecimal(outputQuantity)
      if (!Number.isFinite(batchQty) || batchQty <= 0) {
        const err: ActionFailure = {
          ok: false,
          code: 'INVALID_LINE',
          message: 'Số sản phẩm trong công thức phải lớn hơn 0.',
          retryable: false,
        }
        setLocalFailure(err)
        return err
      }
      const cleaned = lines.filter((line) => line.material_id || line.batch_quantity.trim())
      if (!cleaned.length) {
        const err: ActionFailure = {
          ok: false,
          code: 'INVALID_LINE',
          message: 'Công thức cần ít nhất 1 nguyên liệu.',
          retryable: false,
        }
        setLocalFailure(err)
        return err
      }
      for (const row of cleaned) {
        const qty = parseStrictDecimal(row.batch_quantity)
        if (!row.material_id || !Number.isFinite(qty) || qty <= 0) {
          const err: ActionFailure = {
            ok: false,
            code: 'INVALID_LINE',
            message: 'Mỗi dòng nguyên liệu cần chọn nguyên liệu và nhập lượng dùng > 0.',
            retryable: false,
          }
          setLocalFailure(err)
          return err
        }
      }
      setLocalFailure(null)
      const res = await saveProductRecipeAction(formData)
      if (!res.ok) setLocalFailure(res)
      return res
    },
    null,
  )

  useEffect(() => {
    if (actionState?.ok && handledRef.current !== actionState.data.id) {
      handledRef.current = actionState.data.id
      onSuccess?.()
    }
  }, [actionState, onSuccess])

  const selectedOutput = activeProducts.find((p) => p.id === outputId)
  const batchQtyNum = parseStrictDecimal(outputQuantity)

  // Send batch total in `quantity_per_output` per coordinator & RPC contract; SQL normalizes once by output_quantity.
  const serializedLines = useMemo(
    () =>
      lines
        .map((line) => ({
          material_id: line.material_id,
          quantity_per_output: parseStrictDecimal(line.batch_quantity),
        }))
        .filter((line) => line.material_id && Number.isFinite(line.quantity_per_output) && line.quantity_per_output > 0),
    [lines],
  )

  const activeError = localFailure ?? (actionState && !actionState.ok ? actionState : null)

  return (
    <form action={formAction} className="grid gap-4" noValidate>
      <input name="output_product_id" type="hidden" value={outputId} />
      <input name="lines" type="hidden" value={JSON.stringify(serializedLines)} />

      {activeError ? (
        <div className="wb-alert wb-alert-error" role="alert">
          <span>{formatCatalogError(activeError)}</span>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="recipe-output-product">Sản phẩm đầu ra</Label>
          <Select onValueChange={setOutputId} value={outputId}>
            <SelectTrigger className="w-full bg-white" id="recipe-output-product">
              <SelectValue placeholder="Chưa chọn sản phẩm…" />
            </SelectTrigger>
            <SelectContent>
              {activeProducts.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name} ({p.unit})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="recipe-output-qty">
            Số sản phẩm trong mẻ công thức {selectedOutput ? `(${selectedOutput.unit})` : ''}
          </Label>
          <Input
            id="recipe-output-qty"
            inputMode="decimal"
            name="output_quantity"
            onChange={(e) => setOutputQuantity(normalizeDecimalInput(e.target.value))}
            placeholder="Ví dụ: 1"
            required
            value={outputQuantity}
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pt-3 border-t" style={{ borderColor: 'var(--theme-border)' }}>
        <div>
          <p className="wb-eyebrow" style={{ fontSize: 11 }}>
            NGUYÊN LIỆU ĐỊNH MỨC (CHỈ HÀNG HÓA)
          </p>
          <h3 className="m-0 text-sm font-bold">Thành phần cho cả mẻ</h3>
        </div>
        <Button
          disabled={!recipeMaterials.length}
          onClick={() =>
            setLines((curr) => [...curr, { line_id: createUUID(), material_id: '', batch_quantity: '' }])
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
          {lines.map((line, index) => {
            const mat = recipeMaterials.find((m) => m.id === line.material_id)
            const total = parseStrictDecimal(line.batch_quantity)
            const perUnit =
              Number.isFinite(total) && total > 0 && Number.isFinite(batchQtyNum) && batchQtyNum > 0
                ? roundScale(total / batchQtyNum, 3)
                : null

            return (
              <div
                className="grid gap-2.5 sm:grid-cols-[1.5fr_1fr_auto] items-end p-3 rounded-xl border"
                key={line.line_id}
                style={{ borderColor: 'var(--theme-border)', background: 'var(--theme-surface-muted)' }}
              >
                <div className="grid gap-1">
                  <Label htmlFor={`recipe-mat-${line.line_id}`}>Nguyên liệu {index + 1}</Label>
                  <Select
                    onValueChange={(val) =>
                      setLines((curr) =>
                        curr.map((row) => (row.line_id === line.line_id ? { ...row, material_id: val } : row)),
                      )
                    }
                    value={line.material_id}
                  >
                    <SelectTrigger className="w-full bg-white" id={`recipe-mat-${line.line_id}`}>
                      <SelectValue placeholder="Chưa chọn nguyên liệu…" />
                    </SelectTrigger>
                    <SelectContent>
                      {recipeMaterials.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.name} ({m.unit})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid gap-1">
                  <Label htmlFor={`recipe-qty-${line.line_id}`}>
                    Lượng dùng cả mẻ {mat ? `(${mat.unit})` : ''}
                  </Label>
                  <Input
                    className="bg-white"
                    id={`recipe-qty-${line.line_id}`}
                    inputMode="decimal"
                    onChange={(e) => {
                      const val = normalizeDecimalInput(e.target.value)
                      setLines((curr) =>
                        curr.map((row) => (row.line_id === line.line_id ? { ...row, batch_quantity: val } : row)),
                      )
                    }}
                    placeholder="Ví dụ: 5"
                    value={line.batch_quantity}
                  />
                  {perUnit !== null && selectedOutput && mat ? (
                    <small className="text-xs mono-num" style={{ color: 'var(--theme-foreground-muted)' }}>
                      Cần cho 1 {selectedOutput.unit}: {formatQuantity(perUnit)} {mat.unit}
                    </small>
                  ) : null}
                </div>

                {lines.length > 1 ? (
                  <Button
                    aria-label={`Xóa nguyên liệu ${index + 1}`}
                    onClick={() => setLines((curr) => curr.filter((row) => row.line_id !== line.line_id))}
                    size="icon-sm"
                    type="button"
                    variant="ghost"
                  >
                    <Trash2 aria-hidden="true" size={14} />
                  </Button>
                ) : null}
              </div>
            )
          })}
        </div>
      ) : (
        <p className="text-xs m-0" style={{ color: 'var(--theme-foreground-muted)' }}>
          Chưa có nguyên liệu theo công thức nào đang hoạt động.
        </p>
      )}

      <div className="flex justify-end gap-2 pt-3 border-t" style={{ borderColor: 'var(--theme-border)' }}>
        {onCancel ? (
          <Button disabled={isPending} onClick={onCancel} type="button" variant="outline">
            Hủy
          </Button>
        ) : null}
        <Button disabled={isPending || !activeProducts.length || !recipeMaterials.length} type="submit">
          {isPending ? 'Đang lưu…' : 'Lưu công thức'}
        </Button>
      </div>
    </form>
  )
}
