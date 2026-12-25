import { createClient } from '@supabase/supabase-js'
import { readLocalSupabaseConfig } from './local-supabase'

export const testUsers = {
  owner: { email: 'e2e-owner@flower-test.local', password: 'LocalOnly-E2E-2026!' },
  staff: { email: 'e2e-staff@flower-test.local', password: 'LocalOnly-E2E-2026!' },
}

export type TestProductInput = {
  name: string
  sku?: string
  unit?: string
  quantity?: number
  costPerUnit?: number
  pricePerUnit?: number
  isSellable?: boolean
  /** Transitional compatibility for existing E2E call sites. New factories should use createTestMaterial. */
  usageMode?: 'recipe' | 'flexible'
  isPackaging?: boolean
  isProducible?: boolean
}

export type TestMaterialInput = Pick<TestProductInput, 'name' | 'sku' | 'unit' | 'quantity' | 'costPerUnit' | 'usageMode' | 'isPackaging'>

async function createTypedItem(kind: 'material' | 'product', input: TestProductInput) {
  const local = readLocalSupabaseConfig()
  const client = createClient(local.apiUrl, local.publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const sku = input.sku ?? `E2E-${crypto.randomUUID()}`
  const unit = input.unit ?? 'cành'
  const { error: authError } = await client.auth.signInWithPassword({ email: testUsers.owner.email, password: testUsers.owner.password })
  if (authError) throw new Error('Local E2E owner could not sign in for catalog fixture creation.')
  const common = {
    p_id: null, p_sku: sku, p_name: input.name, p_category: 'E2E test', p_unit: unit,
    p_low_stock_threshold: 0, p_notes: 'Created by local Playwright tests', p_image_paths: [],
  }
  const { data: id, error } = kind === 'material'
    ? await client.rpc('save_material', { ...common, p_usage_mode: input.usageMode ?? 'recipe', p_is_packaging: input.isPackaging ?? false })
    : await client.rpc('save_product', { ...common, p_price_per_unit: input.pricePerUnit ?? 0, p_is_sellable: input.isSellable ?? false })
  if (error) throw error
  const quantity = input.quantity ?? 0
  if (quantity > 0) {
    const { error: adjustmentError } = await client.rpc('post_stock_adjustment', {
      p_idempotency_key: crypto.randomUUID(), p_product_id: id, p_quantity_delta: quantity,
      p_reason: 'E2E opening test stock', p_incoming_unit_cost: input.costPerUnit ?? 0,
    })
    if (adjustmentError) throw adjustmentError
  }
  return { id: String(id), name: input.name, unit }
}

export async function createTestMaterial(input: TestMaterialInput) {
  return createTypedItem('material', input)
}

export async function createTestProduct(input: TestProductInput) {
  const legacyProductSignal = input.isProducible === true || input.isSellable === true || input.pricePerUnit !== undefined
  return createTypedItem(legacyProductSignal ? 'product' : 'material', input)
}

export async function createProductRecipe(outputProductId: string, inputProductId: string, quantityPerOutput: number) {
  const local = readLocalSupabaseConfig()
  const admin = createClient(local.apiUrl, local.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: owner, error: ownerError } = await admin.auth.admin.listUsers({ perPage: 1000 })
  if (ownerError) throw ownerError
  const ownerId = owner.users.find((user) => user.email === testUsers.owner.email)?.id
  if (!ownerId) throw new Error('Local E2E owner is missing')

  const { data: recipe, error: recipeError } = await admin.from('product_recipes').insert({
    output_product_id: outputProductId,
    output_quantity: 1,
    updated_by: ownerId,
  }).select('id').single()
  if (recipeError) throw recipeError
  const { error: lineError } = await admin.from('product_recipe_lines').insert({
    recipe_id: recipe.id,
    input_product_id: inputProductId,
    input_name_snapshot: 'E2E raw material',
    input_unit_snapshot: 'cành',
    quantity_per_output: quantityPerOutput,
  })
  if (lineError) throw lineError
}

export async function getProductRecipe(outputProductId: string) {
  const local = readLocalSupabaseConfig()
  const admin = createClient(local.apiUrl, local.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data, error } = await admin.from('product_recipes')
    .select('output_quantity, product_recipe_lines(quantity_per_output)')
    .eq('output_product_id', outputProductId)
    .single()
  if (error) throw error
  return {
    outputQuantity: Number(data.output_quantity),
    inputQuantitiesPerOutput: data.product_recipe_lines.map((line) => Number(line.quantity_per_output)),
  }
}

export async function getProduct(productId: string) {
  const local = readLocalSupabaseConfig()
  const admin = createClient(local.apiUrl, local.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data, error } = await admin.from('stock_balances').select('quantity, cost_per_unit').eq('item_id', productId).single()
  if (error) throw error
  return { quantity: Number(data.quantity), costPerUnit: Number(data.cost_per_unit) }
}

export async function getProductBySku(sku: string) {
  const local = readLocalSupabaseConfig()
  const admin = createClient(local.apiUrl, local.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: item, error: itemError } = await admin.from('inventory_items').select('id,category').eq('sku', sku).single()
  if (itemError) throw itemError
  const { data, error } = await admin.from('stock_balances').select('quantity, cost_per_unit').eq('item_id', item.id).single()
  if (error) throw error
  return { id: item.id, category: item.category, quantity: Number(data.quantity), costPerUnit: Number(data.cost_per_unit) }
}

export async function getProductMovements(productId: string) {
  const local = readLocalSupabaseConfig()
  const admin = createClient(local.apiUrl, local.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data, error } = await admin.from('inventory_movements')
    .select('id, movement_type, quantity_delta')
    .eq('item_id', productId)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })
  if (error) throw error
  return data.map((movement) => ({
    type: movement.movement_type,
    quantityDelta: Number(movement.quantity_delta),
  }))
}

export async function getLatestSale() {
  const local = readLocalSupabaseConfig()
  const admin = createClient(local.apiUrl, local.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data, error } = await admin.from('sales')
    .select('total_amount, total_cost, gross_profit, status, sale_lines(quantity, subtotal, allocated_discount, revenue)')
    .eq('status', 'posted').order('created_at', { ascending: false }).limit(1).single()
  if (error) throw error
  return data
}

export async function getCurrentReportExpenseTotal() {
  const local = readLocalSupabaseConfig()
  const admin = createClient(local.apiUrl, local.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })
  const monthStart = `${today.slice(0, 7)}-01`
  const { data, error } = await admin.from('operating_expenses')
    .select('amount')
    .is('voided_at', null)
    .gte('expense_date', monthStart)
    .lte('expense_date', today)
  if (error) throw error
  return (data ?? []).reduce((sum, row) => sum + Number(row.amount), 0)
}

export async function login(page: import('@playwright/test').Page, user = testUsers.owner) {
  await page.goto('/sign-in')
  await page.getByLabel('Email tài khoản').fill(user.email)
  await page.getByRole('textbox', { name: 'Mật khẩu' }).fill(user.password)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await page.waitForURL((url) => url.pathname === '/')
}
