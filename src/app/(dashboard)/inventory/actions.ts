'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireStaff } from '@/lib/auth/session'
import type { CatalogErrorCode, MutationResult } from '@/lib/domain/catalog-contract'
import { isLegacySupabaseImagePath, isR2MediaImageKey, isStoredMediaImagePath, MEDIA_IMAGE_MAX_COUNT } from '@/lib/domain/media-images'
import { deleteR2MediaImage, verifyR2MediaImage } from '@/lib/storage/r2'
import { failure, formDecimal, formJson, formText, isUuid, mutationFailure } from '@/lib/server/stock/action-utils'
import type { createClient } from '@/lib/supabase/server'

type SupabaseClient = Awaited<ReturnType<typeof createClient>>
type ItemSaveInput = { id: string | null; sku: string | null; name: string; category: string; unit: string; lowStockThreshold: number; notes: string | null; imagePaths: string[] }

function parseImagePaths(formData: FormData, entity: 'catalog'): string[] | null {
  const parsed = formJson<unknown>(formData, 'image_paths')
  if (!Array.isArray(parsed) || parsed.length > MEDIA_IMAGE_MAX_COUNT
    || parsed.some((path) => typeof path !== 'string' || !isStoredMediaImagePath(path, entity))
    || new Set(parsed).size !== parsed.length) return null
  return parsed as string[]
}

function itemFields(formData: FormData): ItemSaveInput | null {
  const id = formText(formData, 'id') || null
  const threshold = formDecimal(formData, 'low_stock_threshold')
  const name = formText(formData, 'name')
  const unit = formText(formData, 'unit')
  const imagePaths = parseImagePaths(formData, 'catalog')
  if ((id && !isUuid(id)) || !name || !unit || threshold === null || !Number.isFinite(threshold) || threshold < 0 || !imagePaths) return null
  return {
    id, sku: formText(formData, 'sku') || null, name, category: formText(formData, 'category') || 'other', unit,
    lowStockThreshold: threshold, notes: formText(formData, 'notes') || null, imagePaths,
  }
}

async function getOldImagePaths(supabase: SupabaseClient, id: string | null) {
  if (!id) return []
  const { data } = await supabase.from('inventory_items').select('image_paths').eq('id', id).maybeSingle()
  return Array.isArray(data?.image_paths) ? data.image_paths as string[] : []
}

async function verifyNewImages(paths: string[], old: string[]) {
  await Promise.all(paths.filter((path) => isR2MediaImageKey(path) && !old.includes(path)).map(verifyR2MediaImage))
}

async function removeUnusedImagePaths(supabase: SupabaseClient, paths: string[]) {
  const legacy: string[] = []
  for (const imageKey of paths) {
    if (!isR2MediaImageKey(imageKey) && !isLegacySupabaseImagePath(imageKey)) continue
    const [items, receipts] = await Promise.all([
      supabase.from('inventory_items').select('id').contains('image_paths', [imageKey]).limit(1),
      supabase.from('purchase_receipts').select('id').contains('image_paths', [imageKey]).limit(1),
    ])
    if (items.error || receipts.error || items.data?.length || receipts.data?.length) continue
    if (isLegacySupabaseImagePath(imageKey)) legacy.push(imageKey)
    else {
      try { await deleteR2MediaImage(imageKey) } catch { /* a later cleanup can retry */ }
    }
  }
  if (legacy.length) await supabase.storage.from('flower-shop-images').remove(legacy)
}

function refreshCatalog() {
  for (const path of ['/inventory', '/goods', '/receipts', '/production', '/sales', '/reports', '/']) revalidatePath(path)
}

function invalid<T>(code: CatalogErrorCode, message: string): MutationResult<T> {
  return failure(code, message)
}

export async function saveMaterial(formData: FormData): Promise<MutationResult<{ id: string }>> {
  const { supabase, profile } = await requireStaff()
  if (profile.role !== 'OWNER') return invalid('FORBIDDEN', 'Chỉ chủ cửa hàng được sửa hàng hóa.')
  const fields = itemFields(formData)
  const usageMode = formText(formData, 'usage_mode')
  const packagingValue = formText(formData, 'is_packaging')
  const isPackaging = packagingValue === 'true' || packagingValue === 'on'
  if (!fields || !['recipe', 'flexible'].includes(usageMode) || !['true', 'false', 'on', ''].includes(packagingValue) || (isPackaging && usageMode !== 'flexible')) return invalid('INVALID_LINE', 'Thông tin hàng hóa chưa hợp lệ.')
  const oldPaths = await getOldImagePaths(supabase, fields.id)
  try { await verifyNewImages(fields.imagePaths, oldPaths) } catch { return invalid('IMAGE_INVALID', 'Không xác minh được ảnh hàng hóa.') }
  const { data, error } = await supabase.rpc('save_material', {
    p_id: fields.id, p_sku: fields.sku, p_name: fields.name, p_category: fields.category, p_unit: fields.unit,
    p_low_stock_threshold: fields.lowStockThreshold, p_notes: fields.notes, p_image_paths: fields.imagePaths, p_usage_mode: usageMode, p_is_packaging: isPackaging,
  })
  if (error) return mutationFailure(error)
  await removeUnusedImagePaths(supabase, oldPaths.filter((path) => !fields.imagePaths.includes(path)))
  refreshCatalog()
  return { ok: true, data: { id: String(data) } }
}

export async function saveProduct(formData: FormData): Promise<MutationResult<{ id: string }>> {
  const { supabase, profile } = await requireStaff()
  if (profile.role !== 'OWNER') return invalid('FORBIDDEN', 'Chỉ chủ cửa hàng được sửa sản phẩm.')
  const fields = itemFields(formData)
  const price = formDecimal(formData, 'price_per_unit')
  const sellableValue = formText(formData, 'is_sellable')
  const isSellable = sellableValue === 'true' || sellableValue === 'on'
  if (!fields || price === null || !Number.isFinite(price) || price < 0 || !['true', 'false', 'on', ''].includes(sellableValue)) {
    return invalid('INVALID_LINE', 'Thông tin sản phẩm chưa hợp lệ.')
  }
  const oldPaths = await getOldImagePaths(supabase, fields.id)
  try { await verifyNewImages(fields.imagePaths, oldPaths) } catch { return invalid('IMAGE_INVALID', 'Không xác minh được ảnh sản phẩm.') }
  const { data, error } = await supabase.rpc('save_product', {
    p_id: fields.id, p_sku: fields.sku, p_name: fields.name, p_category: fields.category, p_unit: fields.unit,
    p_low_stock_threshold: fields.lowStockThreshold, p_notes: fields.notes, p_image_paths: fields.imagePaths,
    p_price_per_unit: price, p_is_sellable: isSellable,
  })
  if (error) return mutationFailure(error)
  await removeUnusedImagePaths(supabase, oldPaths.filter((path) => !fields.imagePaths.includes(path)))
  refreshCatalog()
  return { ok: true, data: { id: String(data) } }
}

export async function saveProductImagesAction(formData: FormData): Promise<MutationResult<null>> {
  const { supabase } = await requireStaff()
  const id = formText(formData, 'product_id')
  const imagePaths = parseImagePaths(formData, 'catalog')
  if (!isUuid(id) || !imagePaths) return invalid('IMAGE_INVALID', 'Ảnh hàng hóa chưa hợp lệ.')
  const oldPaths = await getOldImagePaths(supabase, id)
  try { await verifyNewImages(imagePaths, oldPaths) } catch { return invalid('IMAGE_INVALID', 'Không xác minh được ảnh hàng hóa.') }
  const { error } = await supabase.rpc('set_product_images', { p_product_id: id, p_image_paths: imagePaths })
  if (error) return mutationFailure(error)
  await removeUnusedImagePaths(supabase, oldPaths.filter((path) => !imagePaths.includes(path)))
  revalidatePath('/inventory')
  revalidatePath('/production')
  return { ok: true, data: null }
}

export async function recordFlexibleUseAction(formData: FormData): Promise<MutationResult<{ id: string }>> {
  const { supabase } = await requireStaff()
  const key = formText(formData, 'idempotency_key')
  const itemId = formText(formData, 'product_id')
  const quantity = formDecimal(formData, 'quantity')
  const reason = formText(formData, 'reason')
  if (!isUuid(key) || !isUuid(itemId) || quantity === null || !Number.isFinite(quantity) || quantity <= 0 || !reason) {
    return invalid('INVALID_LINE', 'Số lượng sử dụng chưa hợp lệ.')
  }
  const { data, error } = await supabase.rpc('post_manual_supply_use', { p_idempotency_key: key, p_product_id: itemId, p_quantity: quantity, p_reason: reason })
  if (error) return mutationFailure(error)
  revalidatePath('/inventory'); revalidatePath('/'); revalidatePath('/reports')
  return { ok: true, data: { id: String(data) } }
}

export async function setFlexibleMaterialQuantityAction(formData: FormData): Promise<MutationResult<{ id: string }>> {
  const { supabase } = await requireStaff()
  const key = formText(formData, 'idempotency_key')
  const materialId = formText(formData, 'material_id')
  const newQuantity = formDecimal(formData, 'new_quantity')
  const newQuantityRaw = formText(formData, 'new_quantity')
  if (!isUuid(key) || !isUuid(materialId) || newQuantity === null || !Number.isFinite(newQuantity)
    || newQuantity < 0 || !/^\d+(?:\.\d{1,3})?$/.test(newQuantityRaw)) {
    return invalid('INVALID_LINE', 'Số lượng tồn mới chưa hợp lệ.')
  }
  const { data, error } = await supabase.rpc('set_flexible_material_quantity', {
    p_idempotency_key: key, p_material_id: materialId, p_new_quantity: newQuantity,
  })
  if (error) return mutationFailure(error)
  refreshCatalog()
  revalidatePath('/inventory/history')
  return { ok: true, data: { id: String(data) } }
}

export async function recordStockAdjustmentAction(formData: FormData): Promise<MutationResult<{ id: string }>> {
  const { supabase, profile } = await requireStaff()
  if (profile.role !== 'OWNER') return invalid('FORBIDDEN', 'Chỉ chủ cửa hàng được điều chỉnh tồn kho.')
  const key = formText(formData, 'idempotency_key')
  const itemId = formText(formData, 'product_id')
  const delta = formDecimal(formData, 'quantity_delta')
  const incomingCost = formDecimal(formData, 'incoming_unit_cost', true)
  const reason = formText(formData, 'reason')
  if (!isUuid(key) || !isUuid(itemId) || delta === null || !Number.isFinite(delta) || delta === 0
    || incomingCost === undefined || (incomingCost !== null && (!Number.isFinite(incomingCost) || incomingCost < 0)) || !reason) {
    return invalid('INVALID_LINE', 'Thông tin điều chỉnh tồn kho chưa hợp lệ.')
  }
  const { data, error } = await supabase.rpc('post_stock_adjustment', {
    p_idempotency_key: key, p_product_id: itemId, p_quantity_delta: delta, p_reason: reason, p_incoming_unit_cost: incomingCost,
  })
  if (error) return mutationFailure(error)
  revalidatePath('/inventory'); revalidatePath('/'); revalidatePath('/reports')
  return { ok: true, data: { id: String(data) } }
}

export async function setInventoryItemActiveAction(formData: FormData): Promise<MutationResult<null>> {
  const itemId = formText(formData, 'product_id')
  const rawActive = formText(formData, 'is_active')
  if (!isUuid(itemId) || !['true', 'false'].includes(rawActive)) {
    return invalid('INVALID_LINE', 'Trạng thái mặt hàng chưa hợp lệ.')
  }
  const { supabase, profile } = await requireStaff()
  if (profile.role !== 'OWNER') {
    return invalid('FORBIDDEN', 'Chỉ chủ cửa hàng được lưu trữ mặt hàng.')
  }
  const { error } = await supabase.rpc('set_inventory_item_active', { p_product_id: itemId, p_is_active: rawActive === 'true' })
  if (error?.code === '23514' && rawActive === 'false') {
    return invalid('INVALID_LINE', 'Tồn kho phải bằng 0 mới có thể ẩn mặt hàng.')
  }
  if (error) return mutationFailure(error)
  refreshCatalog()
  return { ok: true, data: null }
}

export async function saveProductImages(formData: FormData): Promise<void> {
  const result = await saveProductImagesAction(formData)
  if (!result.ok) redirect(`/inventory?error=${result.code.toLowerCase()}`)
  redirect('/inventory?status=images-saved')
}

export async function recordFlexibleUse(formData: FormData): Promise<void> {
  const result = await recordFlexibleUseAction(formData)
  if (!result.ok) redirect(`/inventory?error=${result.code.toLowerCase()}`)
  redirect('/inventory?status=used')
}

export async function recordStockAdjustment(formData: FormData): Promise<void> {
  const result = await recordStockAdjustmentAction(formData)
  if (!result.ok) redirect(`/inventory?error=${result.code.toLowerCase()}`)
  redirect('/inventory?status=adjusted')
}

export async function setInventoryItemActive(productId: string, isActive: boolean, returnTo: '/inventory' | '/production' = '/inventory'): Promise<void> {
  const formData = new FormData()
  formData.set('product_id', productId)
  formData.set('is_active', String(isActive))
  const result = await setInventoryItemActiveAction(formData)
  if (!result.ok) redirect(`${returnTo}?error=update-failed`)
  redirect(`${returnTo}?status=${isActive ? 'reactivated' : 'deactivated'}`)
}

/** Existing dashboard form compatibility. New catalog editors use saveMaterial/saveProduct. */
export async function saveInventoryItem(formData: FormData): Promise<void> {
  const id = formText(formData, 'id')
  const item = id ? await (await requireStaff()).supabase.from('inventory_items').select('kind').eq('id', id).maybeSingle() : null
  const productMode = item?.data?.kind === 'product' || formData.has('price_per_unit') || formData.has('is_sellable')
  const result = productMode ? await saveProduct(formData) : await saveMaterial(formData)
  if (!result.ok) redirect(`/inventory?error=${result.code.toLowerCase()}`)
  redirect('/inventory?status=saved')
}

export async function deactivateGoodsItem(formData: FormData): Promise<void> {
  const productId = formText(formData, 'product_id')
  const update = new FormData()
  update.set('product_id', productId)
  update.set('is_active', 'false')
  const result = await setInventoryItemActiveAction(update)
  if (!result.ok) redirect('/goods?error=update-failed')
  redirect('/goods?status=deactivated')
}
