'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createHash } from 'node:crypto'
import { requireStaff } from '@/lib/auth/session'
import { isR2MediaImageKey, isStoredMediaImagePath, MEDIA_IMAGE_MAX_COUNT } from '@/lib/domain/media-images'
import { canStoreInUnit } from '@/lib/domain/material-options'
import type { ReceiptActionState, ReceiptLineInput, ReceiptSuccess } from '@/lib/domain/catalog-contract'
import { failure, formJson, formText, isUuid, mutationFailure } from '@/lib/server/stock/action-utils'
import { discardUnattachedMediaImage } from '@/app/(dashboard)/media/actions'
import { verifyR2MediaImage } from '@/lib/storage/r2'

function asDecimalString(value: unknown, allowZero: boolean) {
  if (typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value.trim())) return value.trim()
  if (typeof value === 'number' && Number.isFinite(value) && value >= (allowZero ? 0 : Number.MIN_VALUE)) return String(value)
  return null
}

function normalizeLine(value: unknown): ReceiptLineInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const line = value as Record<string, unknown>
  if (!isUuid(String(line.line_id ?? ''))) return null
  const materialId = typeof line.material_id === 'string' && line.material_id ? line.material_id : undefined
  if (materialId && !isUuid(materialId)) return null
  const newValue = line.new_material
  let newMaterial: ReceiptLineInput['new_material']
  if (newValue !== undefined && newValue !== null) {
    if (typeof newValue !== 'object' || Array.isArray(newValue)) return null
    const candidate = newValue as Record<string, unknown>
    if (typeof candidate.name !== 'string' || !candidate.name.trim()
      || typeof candidate.category !== 'string' || typeof candidate.unit !== 'string' || !candidate.unit.trim()
      || !['recipe', 'flexible'].includes(String(candidate.usage_mode))) return null
    const threshold = asDecimalString(candidate.low_stock_threshold, true)
    if (threshold === null) return null
    newMaterial = {
      name: candidate.name.trim(), sku: typeof candidate.sku === 'string' ? candidate.sku.trim() || null : null,
      category: candidate.category.trim(), unit: candidate.unit.trim(), usage_mode: candidate.usage_mode as 'recipe' | 'flexible',
      low_stock_threshold: threshold, notes: typeof candidate.notes === 'string' ? candidate.notes.trim() || null : null,
    }
  }
  if (Boolean(materialId) === Boolean(newMaterial)) return null
  const purchaseQuantity = asDecimalString(line.purchase_quantity, false)
  const factor = asDecimalString(line.conversion_factor, false)
  const price = asDecimalString(line.unit_price_purchase, true)
  const waste = asDecimalString(line.waste_quantity_base ?? '0', true)
  if (!purchaseQuantity || !factor || price === null || waste === null
    || typeof line.purchase_unit !== 'string' || !line.purchase_unit.trim()) return null
  return {
    line_id: String(line.line_id), ...(materialId ? { material_id: materialId } : {}), ...(newMaterial ? { new_material: newMaterial } : {}),
    purchase_quantity: purchaseQuantity, purchase_unit: line.purchase_unit.trim(), conversion_factor: factor,
    unit_price_purchase: price, waste_quantity_base: waste,
    waste_reason: typeof line.waste_reason === 'string' ? line.waste_reason.trim() || null : null,
  }
}

function receiptDate(value: string) {
  const parsed = new Date(`${value}T00:00:00Z`)
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
    ? new Date(`${value}T00:00:00+07:00`).toISOString() : null
}

export async function receiveGoodsAction(_previousState: ReceiptActionState, formData: FormData): Promise<ReceiptActionState> {
  const { supabase, profile } = await requireStaff()
  const key = formText(formData, 'idempotency_key')
  const date = formText(formData, 'received_at')
  const receivedAt = receiptDate(date)
  const note = formText(formData, 'note') || null
  const imagePaths = formJson<unknown>(formData, 'image_paths')
  const rawLines = formJson<unknown>(formData, 'lines')
  if (!isUuid(key) || !receivedAt || !Array.isArray(imagePaths) || !Array.isArray(rawLines) || rawLines.length === 0) {
    return failure('INVALID_LINE', 'Kiểm tra ngày nhập, mã gửi và các dòng nhập.')
  }
  if (imagePaths.length > MEDIA_IMAGE_MAX_COUNT || imagePaths.some((path) => typeof path !== 'string' || !isStoredMediaImagePath(path, 'receipts'))
    || new Set(imagePaths).size !== imagePaths.length) return failure('IMAGE_INVALID', 'Ảnh phiếu nhập không hợp lệ.')
  const normalizedLines: ReceiptLineInput[] = []
  const lineIds = new Set<string>()
  const newSkus = new Set<string>()
  for (const raw of rawLines) {
    const line = normalizeLine(raw)
    if (!line) {
      const result = failure('INVALID_LINE', 'Dòng nhập không hợp lệ.')
      if (typeof raw?.line_id === 'string' && isUuid(raw.line_id)) result.line_id = raw.line_id
      return result
    }
    const line_id = line.line_id
    if (lineIds.has(line_id.toLowerCase())) return { ...failure('DUPLICATE_LINE', 'Mã dòng nhập bị trùng.'), line_id }
    lineIds.add(line_id.toLowerCase())
    const sku = line.new_material?.sku?.toUpperCase()
    if (sku && newSkus.has(sku)) {
      return { ...failure('DUPLICATE_SKU', 'SKU đã được dùng ở dòng trước.'), line_id, field: 'new_material.sku' }
    }
    if (sku) newSkus.add(sku)
    const qty = Number(line.purchase_quantity)
    const factor = Number(line.conversion_factor)
    const waste = Number(line.waste_quantity_base)
    if (line.new_material && !canStoreInUnit(line.purchase_unit, line.new_material.unit)) {
      return { ...failure('INVALID_LINE', 'Đơn vị lưu kho phải bằng hoặc nhỏ hơn đơn vị mua.'), line_id, field: 'new_material.unit' }
    }
    if (line.new_material && line.purchase_unit === line.new_material.unit && factor !== 1) {
      return { ...failure('INVALID_LINE', 'Cùng đơn vị mua và lưu kho thì quy đổi phải bằng 1.'), line_id, field: 'conversion_factor' }
    }
    if (qty <= 0 || factor <= 0 || Math.round(qty * factor * 1000) <= 0 || waste > qty * factor
      || (waste > 0 && !line.waste_reason)) return { ...failure('INVALID_LINE', 'Số lượng, hệ số quy đổi hoặc hao hụt không hợp lệ.'), line_id }
    if (waste > 0 && profile.role !== 'OWNER') return { ...failure('FORBIDDEN', 'Chỉ chủ cửa hàng được ghi nhận hàng hỏng.'), line_id }
    normalizedLines.push(line)
  }
  const existingIds = [...new Set(normalizedLines.flatMap((line) => line.material_id ? [line.material_id] : []))]
  if (existingIds.length) {
    const { data: existingItems, error: itemError } = await supabase
      .from('inventory_items').select('id,unit').in('id', existingIds)
    if (itemError) return failure('TEMPORARY', 'Không thể kiểm tra đơn vị hàng hóa lúc này.')
    const unitsById = new Map((existingItems ?? []).map((item) => [item.id, item.unit]))
    for (const line of normalizedLines) {
      if (!line.material_id) continue
      const stockUnit = unitsById.get(line.material_id)
      if (!stockUnit || !canStoreInUnit(line.purchase_unit, stockUnit)) {
        return { ...failure('INVALID_LINE', 'Đơn vị mua phải bằng hoặc lớn hơn đơn vị lưu kho.'), line_id: line.line_id, field: 'purchase_unit' }
      }
      if (line.purchase_unit === stockUnit && Number(line.conversion_factor) !== 1) {
        return { ...failure('INVALID_LINE', 'Cùng đơn vị mua và lưu kho thì quy đổi phải bằng 1.'), line_id: line.line_id, field: 'conversion_factor' }
      }
    }
  }
  try {
    await Promise.all((imagePaths as string[]).filter((path): path is string => isR2MediaImageKey(path)).map(verifyR2MediaImage))
  } catch {
    return failure('IMAGE_INVALID', 'Không thể xác minh ảnh đã tải lên.')
  }
  const { data, error } = await supabase.rpc('post_goods_receipt', {
    p_idempotency_key: key, p_received_at: receivedAt, p_note: note,
    p_image_paths: imagePaths as string[], p_lines: normalizedLines,
  })
  if (error) return mutationFailure(error)
  const result = data as Record<string, unknown>
  const success: ReceiptSuccess = {
    ok: true, receipt_id: String(result.receipt_id), posted_at: String(result.posted_at),
    lines: Array.isArray(result.lines) ? result.lines as ReceiptSuccess['lines'] : [], replayed: result.replayed === true,
  }
  revalidatePath('/receipts')
  revalidatePath('/goods')
  revalidatePath('/inventory')
  revalidatePath('/production')
  revalidatePath('/sales')
  revalidatePath('/')
  return success
}

/** Legacy form posts still receive the same structured state; unattached assets are cleaned separately after a confirmed cancel. */
export async function discardReceiptUploads(imagePaths: string[]) {
  const { profile } = await requireStaff()
  if (!Array.isArray(imagePaths) || imagePaths.length > MEDIA_IMAGE_MAX_COUNT) return
  await Promise.all(imagePaths.filter((path) => isR2MediaImageKey(path)).map(discardUnattachedMediaImage))
  void profile
}

function stableLineId(key: string, index: number) {
  const hex = createHash('sha256').update(`${key}:${index}`).digest('hex').slice(0, 32).split('')
  hex[12] = '5'
  hex[16] = ((Number.parseInt(hex[16], 16) & 3) | 8).toString(16)
  const value = hex.join('')
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`
}

/** Compatibility for the old redirect-based receipt form while U2 wires the typed action-state form. */
export async function receiveGoods(formData: FormData): Promise<void> {
  const key = formText(formData, 'idempotency_key')
  const oldLines = formJson<unknown>(formData, 'lines')
  const adapted = new FormData()
  for (const name of ['idempotency_key', 'received_at', 'note', 'image_paths']) adapted.set(name, formText(formData, name) || (name === 'image_paths' ? '[]' : ''))
  if (Array.isArray(oldLines)) {
    adapted.set('lines', JSON.stringify(oldLines.map((value, index) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return value
      const line = value as Record<string, unknown>
      const newMaterial = (line.new_material ?? line.new_item) as Record<string, unknown> | null | undefined
      const lineId = isUuid(String(line.line_id ?? '')) ? String(line.line_id) : stableLineId(key, index)
      return {
        line_id: lineId,
        ...(line.material_id || line.product_id ? { material_id: line.material_id ?? line.product_id } : {}),
        ...(newMaterial ? { new_material: {
          name: newMaterial.name, sku: newMaterial.sku ?? null, category: newMaterial.category ?? 'other',
          unit: newMaterial.unit, usage_mode: newMaterial.usage_mode ?? 'recipe',
          low_stock_threshold: String(newMaterial.low_stock_threshold ?? 0), notes: newMaterial.notes ?? null,
        } } : {}),
        purchase_quantity: String(line.purchase_quantity ?? ''), purchase_unit: line.purchase_unit,
        conversion_factor: String(line.conversion_factor ?? ''), unit_price_purchase: String(line.unit_price_purchase ?? ''),
        waste_quantity_base: String(line.waste_quantity_base ?? '0'), waste_reason: line.waste_reason ?? null,
      }
    })))
  }
  const state = await receiveGoodsAction({ ok: null }, adapted)
  const returnTo = formText(formData, 'return_to') === '/goods' ? '/goods' : '/receipts'
  if (state.ok === false) redirect(`${returnTo}?error=${state.code.toLowerCase()}`)
  revalidatePath(returnTo)
  redirect(`${returnTo}?status=received`)
}
