'use client'

import { createUUID } from '@/lib/client/uuid'
import { useActionState, useEffect, useMemo, useRef, useState } from 'react'
import { Package, Plus, ShoppingBag, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatCatalogError, normalizeDecimalInput, parseStrictDecimal, roundScale } from '@/lib/client/catalog-errors'
import type { ActionFailure, CatalogActions, MaterialRow, MutationResult, ProductRow, UUID } from '@/lib/domain/catalog-contract'
import { formatCurrency, formatQuantity } from '@/lib/domain/format'

type SaleDraftLine = {
  line_id: string
  product_id: string
  quantity: string
  unit_price: string
}

type SaleFlexibleDraftLine = {
  line_id: string
  material_id: string
  quantity_used: string
  reason: string
}

type SaleResult = MutationResult<{ id: UUID }> | null

export function StockSaleForm({
  products,
  materials,
  completeSaleAction,
  onSuccess,
  onCancel,
}: {
  products: ProductRow[]
  materials: MaterialRow[]
  completeSaleAction: CatalogActions['completeSale']
  onSuccess?: (saleId: UUID) => void
  onCancel?: () => void
}) {
  const sellableProducts = useMemo(
    () => products.filter((p) => p.is_active && p.is_sellable),
    [products],
  )
  const flexibleMaterials = useMemo(
    () => materials.filter((m) => m.is_active && m.is_packaging),
    [materials],
  )

  const [lines, setLines] = useState<SaleDraftLine[]>(() => [
    { line_id: createUUID(), product_id: '', quantity: '1', unit_price: '' },
  ])
  const [flexible, setFlexible] = useState<SaleFlexibleDraftLine[]>([])
  const [discountAmount, setDiscountAmount] = useState('0')
  const [note, setNote] = useState('')
  const [idempotencyKey, setIdempotencyKey] = useState<UUID>(() => createUUID())

  const handledRef = useRef<string | null>(null)
  const [localFailure, setLocalFailure] = useState<ActionFailure | null>(null)

  const [actionState, formAction, isPending] = useActionState<SaleResult, FormData>(
    async (_prev, formData) => {
      if (!lines.length) {
        const err: ActionFailure = {
          ok: false,
          code: 'INVALID_LINE',
          message: 'Đơn bán cần ít nhất 1 sản phẩm mở bán.',
          retryable: false,
        }
        setLocalFailure(err)
        return err
      }

      for (const line of lines) {
        const qty = parseStrictDecimal(line.quantity)
        const price = parseStrictDecimal(line.unit_price)
        if (!line.product_id || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price < 0) {
          const err: ActionFailure = {
            ok: false,
            code: 'INVALID_LINE',
            message: 'Mỗi dòng bán cần chọn sản phẩm mở bán, số lượng > 0 và đơn giá >= 0.',
            retryable: false,
          }
          setLocalFailure(err)
          return err
        }
      }

      for (const flex of flexible) {
        const qty = parseStrictDecimal(flex.quantity_used)
        if (!flex.material_id || !Number.isFinite(qty) || qty <= 0 || !flex.reason.trim()) {
          const err: ActionFailure = {
            ok: false,
            code: 'INVALID_LINE',
            message: 'Vật tư gói kèm cần chọn phụ kiện, vật tư dùng thêm, lượng dùng > 0 và lý do rõ ràng.',
            retryable: false,
          }
          setLocalFailure(err)
          return err
        }
      }

      const discount = parseStrictDecimal(discountAmount)
      if (!Number.isFinite(discount) || discount < 0) {
        const err: ActionFailure = {
          ok: false,
          code: 'INVALID_LINE',
          message: 'Giảm giá đơn hàng không được âm.',
          retryable: false,
        }
        setLocalFailure(err)
        return err
      }

      setLocalFailure(null)
      const res = await completeSaleAction(formData)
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

  const serializedLines = useMemo(
    () =>
      lines
        .map((line) => ({
          product_id: line.product_id,
          quantity: parseStrictDecimal(line.quantity),
          unit_price: parseStrictDecimal(line.unit_price),
        }))
        .filter((line) => line.product_id && Number.isFinite(line.quantity) && line.quantity > 0 && Number.isFinite(line.unit_price) && line.unit_price >= 0),
    [lines],
  )

  const serializedFlexible = useMemo(
    () =>
      flexible
        .map((line) => ({
          material_id: line.material_id,
          quantity_used: parseStrictDecimal(line.quantity_used),
          reason: line.reason.trim(),
        }))
        .filter((line) => line.material_id && Number.isFinite(line.quantity_used) && line.quantity_used > 0 && line.reason),
    [flexible],
  )

  const summary = useMemo(() => {
    const subtotal = serializedLines.reduce((sum, l) => sum + l.quantity * l.unit_price, 0)
    const discount = parseStrictDecimal(discountAmount)
    const safeDiscount = Number.isFinite(discount) && discount >= 0 ? discount : 0
    const revenue = Math.max(0, roundScale(subtotal - safeDiscount, 2))
    const productCogs = serializedLines.reduce((sum, l) => {
      const prod = sellableProducts.find((p) => p.id === l.product_id)
      return sum + l.quantity * (prod?.cost_per_unit ?? 0)
    }, 0)
    const supplyCogs = serializedFlexible.reduce((sum, f) => {
      const mat = flexibleMaterials.find((m) => m.id === f.material_id)
      return sum + f.quantity_used * (mat?.cost_per_unit ?? 0)
    }, 0)
    const totalCost = roundScale(productCogs + supplyCogs, 2)
    return {
      subtotal: roundScale(subtotal, 2),
      revenue,
      supplyCogs: roundScale(supplyCogs, 2),
      totalCost,
      grossProfit: roundScale(revenue - totalCost, 2),
    }
  }, [discountAmount, flexibleMaterials, sellableProducts, serializedFlexible, serializedLines])

  const activeError = localFailure ?? (actionState && !actionState.ok ? actionState : null)

  return (
    <form action={formAction} className="grid gap-4" noValidate>
      <input name="idempotency_key" type="hidden" value={idempotencyKey} />
      <input name="lines" type="hidden" value={JSON.stringify(serializedLines)} />
      <input name="flexible_uses" type="hidden" value={JSON.stringify(serializedFlexible)} />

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
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold" style={{ color: 'var(--ink-product)' }}>
            <ShoppingBag aria-hidden="true" size={14} /> Sản phẩm bán (Tạo doanh thu)
          </div>
          <Button
            disabled={!sellableProducts.length}
            onClick={() =>
              setLines((curr) => [
                ...curr,
                { line_id: createUUID(), product_id: '', quantity: '1', unit_price: '' },
              ])
            }
            size="sm"
            type="button"
            variant="outline"
          >
            <Plus aria-hidden="true" size={14} /> Thêm sản phẩm
          </Button>
        </div>

        {sellableProducts.length ? (
          <div className="grid gap-2.5">
            {lines.map((line, index) => {
              const prod = sellableProducts.find((p) => p.id === line.product_id)
              return (
                <fieldset
                  className="grid gap-2.5 sm:grid-cols-[1.5fr_0.8fr_1fr_auto] items-end p-3 rounded-xl border"
                  key={line.line_id}
                  style={{ borderColor: 'var(--theme-border)', background: 'var(--theme-surface-muted)' }}
                >
                  <legend className="text-xs font-semibold px-1" style={{ color: 'var(--theme-foreground-muted)' }}>
                    Mặt hàng bán {index + 1}
                  </legend>

                  <div className="grid gap-1">
                    <Label htmlFor={`sale-prod-${index}`}>Sản phẩm mở bán</Label>
                    <Select
                      onValueChange={(val) => {
                        const chosen = sellableProducts.find((p) => p.id === val)
                        setLines((curr) =>
                          curr.map((row) =>
                            row.line_id === line.line_id
                              ? {
                                  ...row,
                                  product_id: val,
                                  unit_price: chosen ? String(chosen.price_per_unit) : row.unit_price,
                                }
                              : row,
                          ),
                        )
                      }}
                      value={line.product_id}
                    >
                      <SelectTrigger className="w-full bg-white" id={`sale-prod-${index}`}>
                        <SelectValue placeholder="Chưa chọn sản phẩm…" />
                      </SelectTrigger>
                      <SelectContent>
                        {sellableProducts.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name} ({p.unit}) · tồn {formatQuantity(p.quantity)} · {formatCurrency(p.price_per_unit)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid gap-1">
                    <Label htmlFor={`sale-qty-${index}`}>
                      Số lượng {prod ? `(${prod.unit})` : ''}
                    </Label>
                    <Input
                      className="bg-white"
                      id={`sale-qty-${index}`}
                      inputMode="decimal"
                      onChange={(e) => {
                        const val = normalizeDecimalInput(e.target.value)
                        setLines((curr) =>
                          curr.map((row) => (row.line_id === line.line_id ? { ...row, quantity: val } : row)),
                        )
                      }}
                      placeholder="1"
                      value={line.quantity}
                    />
                  </div>

                  <div className="grid gap-1">
                    <Label htmlFor={`sale-price-${index}`}>Đơn giá bán (đ)</Label>
                    <Input
                      className="bg-white"
                      id={`sale-price-${index}`}
                      inputMode="decimal"
                      onChange={(e) => {
                        const val = normalizeDecimalInput(e.target.value)
                        setLines((curr) =>
                          curr.map((row) => (row.line_id === line.line_id ? { ...row, unit_price: val } : row)),
                        )
                      }}
                      placeholder="350000"
                      value={line.unit_price}
                    />
                  </div>

                  {lines.length > 1 ? (
                    <Button
                      aria-label={`Xóa mặt hàng ${index + 1}`}
                      onClick={() => setLines((curr) => curr.filter((row) => row.line_id !== line.line_id))}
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
            Chưa có sản phẩm nào được bật trạng thái Mở bán.
          </p>
        )}
      </div>

      {flexibleMaterials.length ? (
        <div
          className="p-3.5 rounded-xl border grid gap-3"
          style={{ borderColor: 'var(--theme-border)', background: 'var(--surface-material)' }}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold" style={{ color: 'var(--ink-material)' }}>
                <Package aria-hidden="true" size={14} /> Vật tư đóng gói đi kèm (Chỉ tính giá vốn · 0đ doanh thu)
              </div>
              <small className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                Giấy gói, ruy băng… dùng thêm khi bán hàng chỉ cộng vào giá vốn, không xuất hiện thành dòng thu tiền.
              </small>
            </div>
            <Button
              onClick={() =>
                setFlexible((curr) => [
                  ...curr,
                  { line_id: createUUID(), material_id: '', quantity_used: '', reason: 'Đóng gói đơn bán' },
                ])
              }
              size="sm"
              type="button"
              variant="outline"
            >
              <Plus aria-hidden="true" size={14} /> Thêm vật tư gói
            </Button>
          </div>

          {flexible.map((row, index) => {
            const mat = flexibleMaterials.find((m) => m.id === row.material_id)
            return (
              <fieldset
                className="grid gap-2.5 sm:grid-cols-[1.2fr_0.8fr_1.2fr_auto] items-end p-2.5 rounded-lg border bg-white"
                key={row.line_id}
                style={{ borderColor: 'var(--theme-border)' }}
              >
                <legend className="text-xs font-semibold px-1" style={{ color: 'var(--ink-material)' }}>
                  Vật tư gói {index + 1}
                </legend>
                <div className="grid gap-1">
                  <Label htmlFor={`sale-flex-mat-${index}`}>Phụ kiện, vật tư dùng thêm</Label>
                  <Select
                    onValueChange={(val) =>
                      setFlexible((curr) =>
                        curr.map((item) => (item.line_id === row.line_id ? { ...item, material_id: val } : item)),
                      )
                    }
                    value={row.material_id}
                  >
                    <SelectTrigger className="w-full" id={`sale-flex-mat-${index}`}>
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

                <div className="grid gap-1">
                  <Label htmlFor={`sale-flex-qty-${index}`}>
                    Lượng dùng {mat ? `(${mat.unit})` : ''}
                  </Label>
                  <Input
                    id={`sale-flex-qty-${index}`}
                    inputMode="decimal"
                    onChange={(e) => {
                      const val = normalizeDecimalInput(e.target.value)
                      setFlexible((curr) =>
                        curr.map((item) => (item.line_id === row.line_id ? { ...item, quantity_used: val } : item)),
                      )
                    }}
                    placeholder="Ví dụ: 1"
                    value={row.quantity_used}
                  />
                </div>

                <div className="grid gap-1">
                  <Label htmlFor={`sale-flex-reason-${index}`}>Lý do</Label>
                  <Input
                    id={`sale-flex-reason-${index}`}
                    onChange={(e) =>
                      setFlexible((curr) =>
                        curr.map((item) => (item.line_id === row.line_id ? { ...item, reason: e.target.value } : item)),
                      )
                    }
                    placeholder="Đóng gói đơn bán"
                    value={row.reason}
                  />
                </div>

                <Button
                  aria-label={`Xóa vật tư gói ${index + 1}`}
                  onClick={() => setFlexible((curr) => curr.filter((item) => item.line_id !== row.line_id))}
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
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="sale-discount">Giảm giá toàn đơn (đ)</Label>
          <Input
            id="sale-discount"
            inputMode="decimal"
            name="discount_amount"
            onChange={(e) => setDiscountAmount(normalizeDecimalInput(e.target.value))}
            placeholder="0"
            value={discountAmount}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="sale-note">Ghi chú đơn hàng</Label>
          <Input
            id="sale-note"
            name="note"
            onChange={(e) => setNote(e.target.value)}
            placeholder="Tên khách, thiệp chúc hoặc yêu cầu giao…"
            value={note}
          />
        </div>
      </div>

      <div
        className="p-3 rounded-xl border grid gap-1.5 sm:grid-cols-4 text-xs"
        style={{ borderColor: 'var(--theme-border)', background: 'var(--theme-surface-muted)' }}
      >
        <div>
          <span className="block" style={{ color: 'var(--theme-foreground-muted)' }}>
            Doanh thu thực thu
          </span>
          <strong className="text-sm mono-num" style={{ color: 'var(--theme-primary-link)' }}>
            {formatCurrency(summary.revenue)}
          </strong>
        </div>
        <div>
          <span className="block" style={{ color: 'var(--theme-foreground-muted)' }}>
            Chi phí vật tư gói
          </span>
          <strong className="text-sm mono-num">{formatCurrency(summary.supplyCogs)}</strong>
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
          {isPending ? 'Đang hoàn tất…' : 'Hoàn tất bán hàng'}
        </Button>
      </div>
    </form>
  )
}
