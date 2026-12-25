'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireStaff } from '@/lib/auth/session'
import type { MutationResult } from '@/lib/domain/catalog-contract'
import { failure, formDecimal, formJson, formText, isUuid, mutationFailure } from '@/lib/server/stock/action-utils'

type SaleLine = { product_id: string; quantity: number; unit_price: number }
type UseLine = { material_id: string; quantity_used: number; reason: string }
type ProductionUseLine = { material_id: string; quantity_used: number }

function rows<T>(formData: FormData, key: string): T[] | null {
  const value = formJson<unknown>(formData, key)
  return Array.isArray(value) ? value as T[] : null
}

function validFlexible(lines: UseLine[]) {
  return lines.every((line) => isUuid(line.material_id) && Number.isFinite(line.quantity_used)
    && line.quantity_used > 0 && typeof line.reason === 'string' && Boolean(line.reason.trim()))
}

export async function completeSaleAction(formData: FormData): Promise<MutationResult<{ id: string }>> {
  const { supabase } = await requireStaff()
  const key = formText(formData, 'idempotency_key')
  const lines = rows<SaleLine>(formData, 'lines')
  const flexible = rows<UseLine>(formData, 'flexible_uses')
  const discount = formDecimal(formData, 'discount_amount')
  const note = formText(formData, 'note') || null
  if (!isUuid(key) || !lines?.length || !flexible || discount === null || !Number.isFinite(discount) || discount < 0
    || !lines.every((line) => isUuid(line.product_id) && Number.isFinite(line.quantity) && line.quantity > 0
      && Number.isFinite(line.unit_price) && line.unit_price >= 0) || !validFlexible(flexible)) {
    return failure('INVALID_LINE', 'Thông tin bán hàng chưa hợp lệ.')
  }
  const { data, error } = await supabase.rpc('complete_sale', {
    p_idempotency_key: key, p_sold_at: new Date().toISOString(), p_note: note,
    p_discount_amount: discount, p_lines: lines, p_flexible_uses: flexible,
  })
  if (error) return mutationFailure(error)
  revalidatePath('/sales'); revalidatePath('/inventory'); revalidatePath('/reports'); revalidatePath('/')
  return { ok: true, data: { id: String(data) } }
}

export async function makeAndSellProductAction(formData: FormData): Promise<MutationResult<{ id: string }>> {
  const { supabase } = await requireStaff()
  const key = formText(formData, 'idempotency_key')
  const outputId = formText(formData, 'output_product_id')
  const quantity = formDecimal(formData, 'quantity')
  const unitPrice = formDecimal(formData, 'unit_price')
  const discount = formDecimal(formData, 'discount_amount')
  const note = formText(formData, 'note') || null
  const inputs = rows<ProductionUseLine>(formData, 'production_inputs')
  const productionFlexible = rows<UseLine>(formData, 'production_flexible_uses')
  const saleFlexible = rows<UseLine>(formData, 'sale_flexible_uses')
  if (!isUuid(key) || !isUuid(outputId) || quantity === null || !Number.isFinite(quantity) || quantity <= 0
    || unitPrice === null || !Number.isFinite(unitPrice) || unitPrice < 0
    || discount === null || !Number.isFinite(discount) || discount < 0
    || !inputs || !productionFlexible || !saleFlexible
    || !inputs.every((line) => isUuid(line.material_id) && Number.isFinite(line.quantity_used) && line.quantity_used > 0)
    || !validFlexible(productionFlexible) || !validFlexible(saleFlexible)
    || (!inputs.length && !productionFlexible.length)) return failure('INVALID_LINE', 'Thông tin làm và bán sản phẩm chưa hợp lệ.')
  const { data, error } = await supabase.rpc('make_and_sell_product', {
    p_idempotency_key: key, p_output_product_id: outputId, p_quantity: quantity,
    p_unit_price: unitPrice, p_discount_amount: discount, p_note: note,
    p_production_inputs: inputs, p_production_flexible_uses: productionFlexible, p_sale_flexible_uses: saleFlexible,
  })
  if (error) return mutationFailure(error)
  revalidatePath('/sales'); revalidatePath('/production'); revalidatePath('/inventory'); revalidatePath('/reports'); revalidatePath('/')
  return { ok: true, data: { id: String(data) } }
}

export async function completeSale(formData: FormData): Promise<void> {
  const result = await completeSaleAction(formData)
  if (!result.ok) redirect(`/sales?modal=create&error=${result.code.toLowerCase()}`)
  redirect('/sales?status=completed')
}

export async function makeAndSellProduct(formData: FormData): Promise<void> {
  const result = await makeAndSellProductAction(formData)
  if (!result.ok) redirect(`/sales?modal=made&error=${result.code.toLowerCase()}`)
  redirect('/sales?status=made-to-order')
}
