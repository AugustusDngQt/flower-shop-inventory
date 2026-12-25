'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireStaff } from '@/lib/auth/session'
import type { MutationResult } from '@/lib/domain/catalog-contract'
import { isR2MediaConfigured } from '@/lib/media/images'
import { isR2MediaImageKey, isStoredMediaImagePath, MEDIA_IMAGE_MAX_COUNT } from '@/lib/domain/media-images'
import { createProductionBatchFormSchema } from '@/lib/domain/production-validation'
import { verifyR2MediaImage } from '@/lib/storage/r2'
import { failure, formDecimal, formJson, formText, isUuid, mutationFailure } from '@/lib/server/stock/action-utils'

type RecipeLine = { material_id: string; quantity_per_output: number }

function rows<T>(formData: FormData, key: string): T[] | null {
  const value = formJson<unknown>(formData, key)
  return Array.isArray(value) ? value as T[] : null
}

export async function saveProductRecipeAction(formData: FormData): Promise<MutationResult<{ id: string }>> {
  const { supabase, profile } = await requireStaff()
  if (profile.role !== 'OWNER') return failure('FORBIDDEN', 'Chỉ chủ cửa hàng được sửa công thức.')
  const outputId = formText(formData, 'output_product_id')
  const outputQuantity = formDecimal(formData, 'output_quantity')
  const lines = rows<RecipeLine>(formData, 'lines')
  if (!isUuid(outputId) || outputQuantity === null || !Number.isFinite(outputQuantity) || outputQuantity <= 0
    || !lines?.length || !lines.every((line) => line !== null && typeof line === 'object' && isUuid(line.material_id) && Number.isFinite(line.quantity_per_output) && line.quantity_per_output > 0)) {
    return failure('INVALID_LINE', 'Công thức sản phẩm chưa hợp lệ.')
  }
  const { data, error } = await supabase.rpc('save_product_recipe', {
    p_output_product_id: outputId, p_output_quantity: outputQuantity, p_lines: lines,
  })
  if (error) return mutationFailure(error)
  revalidatePath('/production'); revalidatePath('/production/recipes')
  return { ok: true, data: { id: String(data) } }
}

export async function addProductAction(formData: FormData): Promise<MutationResult<{ id: string }>> {
  const { supabase } = await requireStaff()
  const raw = Object.fromEntries(formData.entries())
  const parsed = createProductionBatchFormSchema().safeParse(raw)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return { ...failure('INVALID_LINE', issue?.message ?? 'Thông tin sản xuất chưa hợp lệ.'), field: issue?.path.join('.') }
  }
  const validatedData = parsed.data
  const isCreating = validatedData.production_mode === 'create'
  const key = validatedData.idempotency_key
  const outputId = validatedData.output_product_id
  const outputQuantity = validatedData.output_quantity
  const note = validatedData.note?.trim() || null
  const inputs = validatedData.inputs
  const accessoryCost = validatedData.accessory_cost

  if (isCreating) {
    const itemIds = [...new Set(inputs.map((line) => line.material_id))]
    const { data: balances, error: balanceError } = await supabase
      .from('stock_balances')
      .select('item_id,cost_per_unit')
      .in('item_id', itemIds)
    if (balanceError) return mutationFailure(balanceError)
    const costByItem = new Map((balances ?? []).map((row) => [String(row.item_id), Number(row.cost_per_unit)]))
    const estimatedBatchCost = inputs.reduce((total, line) => {
      const materialCost = costByItem.get(line.material_id) ?? 0
      return total + Math.round(line.quantity_used * materialCost * 100) / 100
    }, accessoryCost)
    const priced = createProductionBatchFormSchema(estimatedBatchCost / outputQuantity).safeParse(raw)
    if (!priced.success) {
      const issue = priced.error.issues[0]
      const isPriceIssue = issue?.path[0] === 'new_product_price' && issue.message.includes('cao hơn')
      return {
        ...failure(isPriceIssue ? 'PRICE_BELOW_COST' : 'INVALID_LINE', issue?.message ?? 'Thông tin sản xuất chưa hợp lệ.'),
        field: issue?.path.join('.') || undefined,
      }
    }
  }

  const production = {
    p_idempotency_key: key, p_output_quantity: outputQuantity,
    p_note: note, p_inputs: inputs, p_accessory_cost: accessoryCost,
  }
  let result
  if (isCreating) {
    const name = validatedData.new_product_name ?? ''
    const unit = validatedData.new_product_unit ?? ''
    const price = validatedData.new_product_price
    const paths = formJson<unknown>(formData, 'image_paths')
    if (!Array.isArray(paths) || paths.length > MEDIA_IMAGE_MAX_COUNT
      || paths.some((path) => typeof path !== 'string' || !isStoredMediaImagePath(path, 'catalog'))
      || new Set(paths).size !== paths.length || (isR2MediaConfigured() && !paths.length)) {
      return failure('IMAGE_INVALID', 'Ảnh sản phẩm chưa hợp lệ.')
    }
    try {
      await Promise.all((paths as string[]).filter((path) => isR2MediaImageKey(path)).map(verifyR2MediaImage))
    } catch { return failure('IMAGE_INVALID', 'Không xác minh được ảnh sản phẩm.') }
    result = await supabase.rpc('create_and_make_product_with_accessory_cost', {
      ...production, p_name: name, p_unit: unit, p_price_per_unit: price, p_image_paths: paths,
    })
  } else {
    result = await supabase.rpc('make_product_with_accessory_cost', { ...production, p_output_product_id: outputId })
  }
  const { data, error } = result
  if (error) return mutationFailure(error)
  for (const path of ['/production', '/inventory', '/inventory/history', '/goods', '/', '/sales', '/reports']) revalidatePath(path)
  return { ok: true, data: { id: String(data) } }
}

export async function saveProductRecipe(formData: FormData): Promise<void> {
  const result = await saveProductRecipeAction(formData)
  const outputId = formText(formData, 'output_product_id')
  if (!result.ok) redirect(`/production/recipes?modal=edit&product=${outputId}&error=${result.code.toLowerCase()}`)
  redirect('/production/recipes?status=saved')
}

export async function addProduct(formData: FormData): Promise<void> {
  const result = await addProductAction(formData)
  if (!result.ok) redirect(`/production?error=${result.code.toLowerCase()}`)
  redirect('/production?status=added')
}
