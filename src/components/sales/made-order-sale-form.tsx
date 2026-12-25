'use client'

import { createUUID } from '@/lib/client/uuid'
import { useMemo, useState, type FormEvent } from 'react'
import { AlertCircle, Package, Plus, Scissors, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { formatCatalogError, normalizeDecimalInput, parseStrictDecimal, roundScale } from '@/lib/client/catalog-errors'
import {
  buildProductionDraftFromDefaults,
  deriveRateFromBatchTotal,
  rescaleDraftRows,
  type ScaledProductionFlexibleDraft,
  type ScaledProductionInputDraft,
} from '@/lib/client/production-scaling'
import type {
  ActionFailure,
  CatalogActions,
  MaterialRow,
  ProductRow,
  ProductionDefaults,
  UUID,
} from '@/lib/domain/catalog-contract'
import { formatCurrency, formatQuantity } from '@/lib/domain/format'

export function MadeOrderSaleForm({
  products,
  materials,
  productionDefaults,
  makeAndSellProductAction,
  onSuccess,
  onCancel,
}: {
  products: ProductRow[]
  materials: MaterialRow[]
  productionDefaults: ProductionDefaults
  makeAndSellProductAction: CatalogActions['makeAndSellProduct']
  onSuccess?: (saleId: UUID) => void
  onCancel?: () => void
}) {
  const sellableProducts = useMemo(
    () => products.filter((p) => p.is_active && p.is_sellable),
    [products],
  )
  const recipeMaterials = useMemo(
    () => materials.filter((m) => m.is_active && m.usage_mode === 'recipe'),
    [materials],
  )
  const flexibleMaterials = useMemo(
    () => materials.filter((m) => m.is_active && m.usage_mode === 'flexible'),
    [materials],
  )
  const packagingMaterials = useMemo(
    () => flexibleMaterials.filter((m) => m.is_packaging),
    [flexibleMaterials],
  )

  const [outputId, setOutputId] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [unitPrice, setUnitPrice] = useState('')
  const [discountAmount, setDiscountAmount] = useState('0')
  const [note, setNote] = useState('')
  const [idempotencyKey, setIdempotencyKey] = useState<UUID>(() => createUUID())

  const [inputs, setInputs] = useState<ScaledProductionInputDraft[]>(() => [
    { line_id: createUUID(), material_id: '', quantity_per_output: 0, quantity_used: '' },
  ])
  const [productionFlexible, setProductionFlexible] = useState<ScaledProductionFlexibleDraft[]>([])
  const [saleFlexible, setSaleFlexible] = useState<ScaledProductionFlexibleDraft[]>([])
  const [incompleteDefaults, setIncompleteDefaults] = useState(false)
  const [defaultSource, setDefaultSource] = useState<'latest' | 'recipe' | 'empty'>('empty')

  const [localFailure, setLocalFailure] = useState<ActionFailure | null>(null)
  const [isPending, setIsPending] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
      event.preventDefault()
      if (isPending) return
      const formData = new FormData(event.currentTarget)
      if (!outputId) {
        const err: ActionFailure = {
          ok: false,
          code: 'INVALID_LINE',
          message: 'Vui lòng chọn thành phẩm mở bán để làm và bán.',
          retryable: false,
        }
        setLocalFailure(err)
        return
      }
      const qtyNum = parseStrictDecimal(quantity)
      const priceNum = parseStrictDecimal(unitPrice)
      const discountNum = parseStrictDecimal(discountAmount)
      if (!Number.isFinite(qtyNum) || qtyNum <= 0 || !Number.isFinite(priceNum) || priceNum < 0 || !Number.isFinite(discountNum) || discountNum < 0) {
        const err: ActionFailure = {
          ok: false,
          code: 'INVALID_LINE',
          message: 'Kiểm tra số lượng làm & bán (> 0), đơn giá (>= 0) và giảm giá (>= 0).',
          retryable: false,
        }
        setLocalFailure(err)
        return
      }

      const validInputs = inputs.filter((r) => r.material_id || r.quantity_used.trim())
      for (const r of validInputs) {
        const q = parseStrictDecimal(r.quantity_used)
        if (!r.material_id || !Number.isFinite(q) || q <= 0) {
          const err: ActionFailure = {
            ok: false,
            code: 'INVALID_LINE',
            message: 'Mỗi dòng nguyên liệu cần chọn hàng hóa và nhập số lượng > 0.',
            retryable: false,
          }
          setLocalFailure(err)
          return
        }
      }

      for (const r of [...productionFlexible, ...saleFlexible]) {
        if (!r.material_id && !r.quantity_used.trim() && !r.reason.trim()) continue
        const q = parseStrictDecimal(r.quantity_used)
        if (!r.material_id || !Number.isFinite(q) || q <= 0 || !r.reason.trim()) {
          const err: ActionFailure = {
            ok: false,
            code: 'INVALID_LINE',
            message: 'Phụ kiện, vật tư dùng thêm cần chọn mặt hàng, lượng dùng > 0 và lý do mới.',
            retryable: false,
          }
          setLocalFailure(err)
          return
        }
      }

      if (!validInputs.length && !productionFlexible.filter((r) => r.material_id).length) {
        const err: ActionFailure = {
          ok: false,
          code: 'INVALID_LINE',
          message: 'Cần ít nhất 1 nguyên liệu hoặc vật tư tiêu hao để làm thành phẩm.',
          retryable: false,
        }
        setLocalFailure(err)
        return
      }

      setLocalFailure(null)
      setIsPending(true)
      try {
        const result = await makeAndSellProductAction(formData)
        if (!result.ok) setLocalFailure(result)
        else {
          setLocalFailure(null)
          onSuccess?.(result.data.id)
        }
      } catch {
        setLocalFailure({
          ok: false,
          code: 'TEMPORARY',
          message: 'Không thể lưu lúc này. Thử lại với cùng mã gửi.',
          retryable: true,
        })
      } finally {
        setIsPending(false)
      }
  }

  function handleSelectOutput(nextId: string) {
    setOutputId(nextId)
    const prod = sellableProducts.find((p) => p.id === nextId)
    if (prod) setUnitPrice(String(prod.price_per_unit))

    const draft = buildProductionDraftFromDefaults(
      nextId,
      quantity,
      productionDefaults,
      recipeMaterials,
      flexibleMaterials,
    )
    setInputs(draft.inputs)
    setProductionFlexible(draft.flexible)
    setIncompleteDefaults(draft.incomplete)
    setDefaultSource(draft.source)
    setLocalFailure(null)
  }

  function handleQuantityChange(nextQty: string) {
    setQuantity(nextQty)
    setInputs((curr) => rescaleDraftRows(curr, nextQty))
    setProductionFlexible((curr) => rescaleDraftRows(curr, nextQty))
  }

  const serializedInputs = useMemo(
    () =>
      inputs
        .map((row) => ({
          material_id: row.material_id,
          quantity_used: parseStrictDecimal(row.quantity_used),
        }))
        .filter((row) => row.material_id && Number.isFinite(row.quantity_used) && row.quantity_used > 0),
    [inputs],
  )

  const serializeFlexibleList = (list: ScaledProductionFlexibleDraft[]) =>
    list
      .map((row) => ({
        material_id: row.material_id,
        quantity_used: parseStrictDecimal(row.quantity_used),
        reason: row.reason.trim(),
      }))
      .filter((row) => row.material_id && Number.isFinite(row.quantity_used) && row.quantity_used > 0 && row.reason)

  const serializedProdFlexible = useMemo(() => serializeFlexibleList(productionFlexible), [productionFlexible])
  const serializedSaleFlexible = useMemo(() => serializeFlexibleList(saleFlexible), [saleFlexible])

  const summary = useMemo(() => {
    const qty = parseStrictDecimal(quantity)
    const price = parseStrictDecimal(unitPrice)
    const discount = parseStrictDecimal(discountAmount)
    const revenue =
      Number.isFinite(qty) && qty > 0 && Number.isFinite(price) && price >= 0
        ? Math.max(0, roundScale(qty * price - (Number.isFinite(discount) && discount > 0 ? discount : 0), 2))
        : 0
    const recipeCost = serializedInputs.reduce((sum, r) => {
      const m = recipeMaterials.find((it) => it.id === r.material_id)
      return sum + r.quantity_used * (m?.cost_per_unit ?? 0)
    }, 0)
    const prodFlexCost = serializedProdFlexible.reduce((sum, r) => {
      const m = flexibleMaterials.find((it) => it.id === r.material_id)
      return sum + r.quantity_used * (m?.cost_per_unit ?? 0)
    }, 0)
    const saleFlexCost = serializedSaleFlexible.reduce((sum, r) => {
      const m = flexibleMaterials.find((it) => it.id === r.material_id)
      return sum + r.quantity_used * (m?.cost_per_unit ?? 0)
    }, 0)
    const totalCost = roundScale(recipeCost + prodFlexCost + saleFlexCost, 2)
    return {
      revenue,
      packagingCost: roundScale(saleFlexCost, 2),
      totalCost,
      grossProfit: roundScale(revenue - totalCost, 2),
    }
  }, [discountAmount, flexibleMaterials, quantity, recipeMaterials, serializedInputs, serializedProdFlexible, serializedSaleFlexible, unitPrice])

  const activeError = localFailure

  function renderFlexibleBlock(
    title: string,
    subtitle: string,
    rows: ScaledProductionFlexibleDraft[],
    setRows: React.Dispatch<React.SetStateAction<ScaledProductionFlexibleDraft[]>>,
    prefix: string,
    defaultReason: string,
    options: MaterialRow[] = flexibleMaterials,
  ) {
    return (
      <div
        className="p-3.5 rounded-xl border grid gap-2.5"
        style={{ borderColor: 'var(--theme-border)', background: 'var(--surface-material)' }}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold" style={{ color: 'var(--ink-material)' }}>
              <Package aria-hidden="true" size={14} /> {title}
            </div>
            <small className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
              {subtitle}
            </small>
          </div>
          <Button
            onClick={() =>
              setRows((curr) => [
                ...curr,
                { line_id: createUUID(), material_id: '', quantity_per_output: 0, quantity_used: '', reason: defaultReason },
              ])
            }
            size="sm"
            type="button"
            variant="outline"
          >
            <Plus aria-hidden="true" size={14} /> Thêm vật tư
          </Button>
        </div>

        {rows.map((row, index) => {
          const mat = options.find((m) => m.id === row.material_id)
          return (
            <fieldset
              className="grid gap-2.5 sm:grid-cols-[1.2fr_0.8fr_1.2fr_auto] items-end p-2.5 rounded-lg border bg-white"
              key={row.line_id}
              style={{ borderColor: 'var(--theme-border)' }}
            >
              <legend className="text-xs font-semibold px-1" style={{ color: 'var(--ink-material)' }}>
                Vật tư {index + 1}
              </legend>
              <div className="grid gap-1">
                <Label htmlFor={`${prefix}-mat-${row.line_id}`}>Phụ kiện, vật tư dùng thêm</Label>
                <Select
                  onValueChange={(val) =>
                    setRows((curr) =>
                      curr.map((item) => (item.line_id === row.line_id ? { ...item, material_id: val } : item)),
                    )
                  }
                  value={row.material_id}
                >
                  <SelectTrigger className="w-full" id={`${prefix}-mat-${row.line_id}`}>
                    <SelectValue placeholder="Chưa chọn vật tư…" />
                  </SelectTrigger>
                  <SelectContent>
                    {options.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name} · còn {formatQuantity(m.quantity)} {m.unit}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1">
                <Label htmlFor={`${prefix}-qty-${row.line_id}`}>
                  Lượng dùng {mat ? `(${mat.unit})` : ''}
                </Label>
                <Input
                  id={`${prefix}-qty-${row.line_id}`}
                  inputMode="decimal"
                  onChange={(e) => {
                    const val = normalizeDecimalInput(e.target.value)
                    const nextRate = deriveRateFromBatchTotal(val, quantity)
                    setRows((curr) =>
                      curr.map((item) =>
                        item.line_id === row.line_id
                          ? { ...item, quantity_used: val, quantity_per_output: nextRate }
                          : item,
                      ),
                    )
                  }}
                  placeholder="1"
                  value={row.quantity_used}
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor={`${prefix}-reason-${row.line_id}`}>Lý do</Label>
                <Input
                  id={`${prefix}-reason-${row.line_id}`}
                  onChange={(e) =>
                    setRows((curr) =>
                      curr.map((item) => (item.line_id === row.line_id ? { ...item, reason: e.target.value } : item)),
                    )
                  }
                  placeholder={defaultReason || 'Nhập lý do sử dụng'}
                  value={row.reason}
                />
              </div>
              <Button
                aria-label={`Xóa vật tư ${index + 1}`}
                onClick={() => setRows((curr) => curr.filter((item) => item.line_id !== row.line_id))}
                size="icon-sm"
                type="button"
                variant="ghost"
              >
                <Trash2 aria-hidden="true" size={14} />
              </Button>
            </fieldset>
          )
        })}
      </div>
    )
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={handleSubmit}>
      <input name="idempotency_key" type="hidden" value={idempotencyKey} />
      <input name="output_product_id" type="hidden" value={outputId} />
      <input name="production_inputs" type="hidden" value={JSON.stringify(serializedInputs)} />
      <input name="production_flexible_uses" type="hidden" value={JSON.stringify(serializedProdFlexible)} />
      <input name="sale_flexible_uses" type="hidden" value={JSON.stringify(serializedSaleFlexible)} />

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

      <div className="p-3.5 rounded-xl border grid gap-3" style={{ borderColor: 'var(--theme-border)' }}>
        <div className="flex items-center gap-2 text-xs font-bold" style={{ color: 'var(--ink-product)' }}>
          <Scissors aria-hidden="true" size={14} /> Thành phẩm làm theo đơn &amp; Giá bán
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="mto-output-product">Sản phẩm mở bán</Label>
            <Select onValueChange={handleSelectOutput} value={outputId}>
              <SelectTrigger className="w-full bg-white" id="mto-output-product">
                <SelectValue placeholder="Chưa chọn sản phẩm…" />
              </SelectTrigger>
              <SelectContent>
                {sellableProducts.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} ({p.unit}) · {formatCurrency(p.price_per_unit)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="mto-quantity">Số lượng làm và bán</Label>
            <Input
              id="mto-quantity"
              inputMode="decimal"
              name="quantity"
              onChange={(e) => handleQuantityChange(normalizeDecimalInput(e.target.value))}
              placeholder="1"
              value={quantity}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="mto-unit-price">Giá bán mỗi đơn vị (đ)</Label>
            <Input
              id="mto-unit-price"
              inputMode="decimal"
              name="unit_price"
              onChange={(e) => setUnitPrice(normalizeDecimalInput(e.target.value))}
              placeholder="350000"
              value={unitPrice}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="mto-discount">Giảm giá đơn (đ)</Label>
            <Input
              id="mto-discount"
              inputMode="decimal"
              name="discount_amount"
              onChange={(e) => setDiscountAmount(normalizeDecimalInput(e.target.value))}
              placeholder="0"
              value={discountAmount}
            />
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="mto-note">Ghi chú đơn / yêu cầu cắm hoa</Label>
            <Textarea
              id="mto-note"
              name="note"
              onChange={(e) => setNote(e.target.value)}
              placeholder="Yêu cầu tông màu, giấy gói, thiệp chúc…"
              rows={2}
              value={note}
            />
          </div>
        </div>
      </div>

      {outputId ? (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="wb-kind-badge wb-kind-material">
            {defaultSource === 'latest'
              ? 'Gợi ý từ lần làm gần nhất'
              : defaultSource === 'recipe'
                ? 'Gợi ý từ công thức'
                : 'Chưa có công thức'}
          </span>
          <span style={{ color: 'var(--theme-foreground-muted)' }}>
            Nếu bước làm hoặc bước bán lỗi, toàn bộ giao dịch được hoàn tác an toàn.
          </span>
        </div>
      ) : null}

      {incompleteDefaults ? (
        <div className="wb-alert wb-alert-warning" role="note">
          <span style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <AlertCircle aria-hidden="true" size={16} style={{ marginTop: 2, flexShrink: 0 }} />
            <span>Một số nguyên liệu ở lần làm cũ đã ngừng hoạt động và được loại khỏi gợi ý.</span>
          </span>
        </div>
      ) : null}

      <div className="grid gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="wb-eyebrow" style={{ fontSize: 11 }}>
              NGUYÊN LIỆU ĐỊNH MỨC (CHỈ HÀNG HÓA)
            </p>
            <h3 className="m-0 text-sm font-bold">Đã dùng để làm</h3>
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
                <Label htmlFor={`mto-in-mat-${row.line_id}`}>Hàng hóa</Label>
                <Select
                  onValueChange={(val) =>
                    setInputs((curr) =>
                      curr.map((item) => (item.line_id === row.line_id ? { ...item, material_id: val } : item)),
                    )
                  }
                  value={row.material_id}
                >
                  <SelectTrigger className="w-full bg-white" id={`mto-in-mat-${row.line_id}`}>
                    <SelectValue placeholder="Chưa chọn nguyên liệu…" />
                  </SelectTrigger>
                  <SelectContent>
                    {recipeMaterials.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name} · còn {formatQuantity(m.quantity)} {m.unit}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1">
                <Label htmlFor={`mto-in-qty-${row.line_id}`}>
                  Lượng thực dùng {mat ? `(${mat.unit})` : ''}
                </Label>
                <Input
                  className="bg-white"
                  id={`mto-in-qty-${row.line_id}`}
                  inputMode="decimal"
                  onChange={(e) => {
                    const val = normalizeDecimalInput(e.target.value)
                    const nextRate = deriveRateFromBatchTotal(val, quantity)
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

      {flexibleMaterials.length
        ? renderFlexibleBlock(
            'Phụ kiện, vật tư dùng khi làm',
            'Tính vào giá vốn thành phẩm làm ra.',
            productionFlexible,
            setProductionFlexible,
            'mto-prod-flex',
            '',
          )
        : null}

      {packagingMaterials.length
        ? renderFlexibleBlock(
            'Vật tư đóng gói khi bán (Chỉ tính giá vốn · 0đ doanh thu)',
            'Tính vào chi phí bán hàng, không tạo dòng doanh thu.',
            saleFlexible,
            setSaleFlexible,
            'mto-sale-flex',
            'Đóng gói đơn làm theo yêu cầu',
            packagingMaterials,
          )
        : null}

      <div
        className="p-3 rounded-xl border grid gap-1.5 sm:grid-cols-4 text-xs"
        style={{ borderColor: 'var(--theme-border)', background: 'var(--theme-surface-muted)' }}
      >
        <div>
          <span className="block" style={{ color: 'var(--theme-foreground-muted)' }}>
            Doanh thu dự kiến
          </span>
          <strong className="text-sm mono-num" style={{ color: 'var(--theme-primary-link)' }}>
            {formatCurrency(summary.revenue)}
          </strong>
        </div>
        <div>
          <span className="block" style={{ color: 'var(--theme-foreground-muted)' }}>
            Chi phí vật tư gói
          </span>
          <strong className="text-sm mono-num">{formatCurrency(summary.packagingCost)}</strong>
        </div>
        <div>
          <span className="block" style={{ color: 'var(--theme-foreground-muted)' }}>
            Tổng giá vốn dự kiến
          </span>
          <strong className="text-sm mono-num">{formatCurrency(summary.totalCost)}</strong>
        </div>
        <div className="sm:text-right">
          <span className="block" style={{ color: 'var(--theme-foreground-muted)' }}>
            Lãi gộp ước tính
          </span>
          <strong className="text-sm mono-num" style={{ color: 'var(--ink-material)' }}>
            {formatCurrency(summary.grossProfit)}
          </strong>
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--theme-border)' }}>
        {onCancel ? (
          <Button disabled={isPending} onClick={onCancel} type="button" variant="outline">
            Hủy
          </Button>
        ) : null}
        <Button disabled={isPending || !sellableProducts.length} type="submit">
          {isPending ? 'Đang ghi nhận…' : 'Làm và bán ngay'}
        </Button>
      </div>
    </form>
  )
}
