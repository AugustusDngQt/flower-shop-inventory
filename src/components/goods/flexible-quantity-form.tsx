'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { createUUID } from '@/lib/client/uuid'
import { formatCatalogError, parseStrictDecimal } from '@/lib/client/catalog-errors'
import type { CatalogActions, MaterialRow, MutationResult } from '@/lib/domain/catalog-contract'
import { formatQuantity } from '@/lib/domain/format'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export function FlexibleQuantityForm({ material, setFlexibleMaterialQuantityAction, onSuccess, onCancel }: {
  material: MaterialRow
  setFlexibleMaterialQuantityAction: CatalogActions['setFlexibleMaterialQuantity']
  onSuccess: () => void
  onCancel: () => void
}) {
  const [newQuantity, setNewQuantity] = useState('')
  const [key] = useState(createUUID)
  const handledRef = useRef(false)
  const [state, formAction, isPending] = useActionState<MutationResult<{ id: string }> | null, FormData>(
    async (_previous, formData) => setFlexibleMaterialQuantityAction(formData),
    null,
  )

  useEffect(() => {
    if (state?.ok && !handledRef.current) {
      handledRef.current = true
      onSuccess()
    }
  }, [state, onSuccess])

  const parsed = parseStrictDecimal(newQuantity)
  const canSubmit = Number.isFinite(parsed) && parsed >= 0 && parsed < material.quantity
    && /^\d+(?:\.\d{1,3})?$/.test(newQuantity)

  return (
    <form action={formAction} className="grid gap-4" noValidate>
      <input name="idempotency_key" type="hidden" value={key} />
      <input name="material_id" type="hidden" value={material.id} />
      <p className="m-0 text-sm">
        Tồn hiện tại: <strong className="mono-num">{formatQuantity(material.quantity)} {material.unit}</strong>
      </p>
      <div className="grid gap-1.5">
        <Label htmlFor="flexible-new-quantity">Số lượng còn lại ({material.unit})</Label>
        <Input
          id="flexible-new-quantity"
          name="new_quantity"
          type="number"
          min="0"
          max={material.quantity}
          step="0.001"
          placeholder="Nhập số tồn mới"
          onChange={(event) => setNewQuantity(event.target.value)}
          value={newQuantity}
          required
        />
        <span className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
          Số lượng mới phải nhỏ hơn tồn hiện tại. Phần chênh lệch được ghi vào lịch sử kho.
        </span>
      </div>
      {state && !state.ok ? <div className="wb-alert wb-alert-error" role="alert">{formatCatalogError(state)}</div> : null}
      <div className="flex justify-end gap-2 pt-3 border-t" style={{ borderColor: 'var(--theme-border)' }}>
        <Button onClick={onCancel} type="button" variant="outline">Hủy</Button>
        <Button disabled={isPending || !canSubmit} type="submit">
          {isPending ? 'Đang cập nhật…' : 'Lưu số lượng mới'}
        </Button>
      </div>
    </form>
  )
}
