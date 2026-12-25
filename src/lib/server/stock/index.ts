import 'server-only'

import { getCurrentStaff, requireStaff } from '@/lib/auth/session'
import { imageUrlMap } from '@/lib/media/images'
import type {
  CatalogOptions,
  CatalogResult,
  HistoryOptions,
  HistoryResult,
  HistoryRow,
  LowStockItem,
  MaterialRow,
  ProductionDefaults,
  ProductRow,
  ReceiptOptions,
  ReceiptRow,
  ReceiptTotals,
  RecipesResult,
  SaleRow,
  SalesOptions,
  SalesResult,
  StockRow,
  StockSummary,
} from '@/lib/domain/catalog-contract'

const PAGE_SIZE = 25
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
type Row = Record<string, unknown>

function num(value: unknown): number {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed : 0
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function nullableStr(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function nextCursor(row: Row): string {
  return Buffer.from(`${str(row.created_at || row.received_at || row.sold_at)}|${str(row.id)}`).toString('base64url')
}

function decodeCursor(value?: string) {
  if (!value) return null
  try {
    const [timestamp, id] = Buffer.from(value, 'base64url').toString().split('|')
    if (!timestamp || !id || !UUID.test(id) || !Number.isFinite(Date.parse(timestamp))) return null
    return { timestamp, id }
  } catch {
    return null
  }
}

function cursorQuery<T extends { or(filters: string): T }>(query: T, cursor?: string, timestampColumn = 'created_at'): T {
  const decoded = decodeCursor(cursor)
  if (!decoded) return query
  return query.or(`${timestampColumn}.lt.${decoded.timestamp},and(${timestampColumn}.eq.${decoded.timestamp},id.lt.${decoded.id})`)
}

function mapStock(row: Row, kind: 'material' | 'product', subtype: Row, balance: Row): StockRow {
  const common = {
    id: str(row.id), kind, sku: nullableStr(row.sku), name: str(row.name), category: str(row.category),
    unit: str(row.unit), quantity: num(balance.quantity), cost_per_unit: num(balance.cost_per_unit),
    low_stock_threshold: num(row.low_stock_threshold), is_active: Boolean(row.is_active),
    notes: nullableStr(row.notes), image_paths: strings(row.image_paths),
  }
  if (kind === 'material') return { ...common, kind, usage_mode: str(subtype.usage_mode) === 'flexible' ? 'flexible' : 'recipe', is_packaging: subtype.is_packaging === true } satisfies MaterialRow
  return { ...common, kind, price_per_unit: num(subtype.price_per_unit), is_sellable: Boolean(subtype.is_sellable) } satisfies ProductRow
}

async function catalogRows(supabase: Awaited<ReturnType<typeof requireStaff>>['supabase'], includeInactive: boolean, onlyId?: string) {
  let itemsQuery = supabase.from('inventory_items').select('id,kind,sku,name,category,unit,low_stock_threshold,is_active,notes,image_paths')
  if (onlyId) itemsQuery = itemsQuery.eq('id', onlyId)
  else itemsQuery = itemsQuery.eq('is_active', !includeInactive)
  const [{ data: items, error: itemError }, { data: materials, error: materialError }, { data: products, error: productError }, { data: balances, error: balanceError }] = await Promise.all([
    itemsQuery.order('name').order('id'),
    supabase.from('materials').select('item_id,usage_mode,is_packaging'),
    supabase.from('products').select('item_id,price_per_unit,is_sellable'),
    supabase.from('stock_balances').select('item_id,quantity,cost_per_unit'),
  ])
  if (itemError) throw itemError
  if (materialError) throw materialError
  if (productError) throw productError
  if (balanceError) throw balanceError
  const materialById = new Map((materials ?? []).map((item: Row) => [str(item.item_id), item]))
  const productById = new Map((products ?? []).map((item: Row) => [str(item.item_id), item]))
  const balanceById = new Map((balances ?? []).map((item: Row) => [str(item.item_id), item]))
  return (items ?? []).flatMap((item: Row) => {
    const id = str(item.id)
    const balance = balanceById.get(id)
    if (!balance) return []
    if (item.kind === 'material') {
      const subtype = materialById.get(id)
      return subtype ? [mapStock(item, 'material', subtype, balance)] : []
    }
    const subtype = productById.get(id)
    return subtype ? [mapStock(item, 'product', subtype, balance)] : []
  })
}

type CurrentStaff = NonNullable<Awaited<ReturnType<typeof getCurrentStaff>>>

export async function loadCatalogForStaff(staff: CurrentStaff, options: CatalogOptions = {}): Promise<CatalogResult> {
  const { supabase, profile } = staff
  const role = profile.role === 'OWNER' ? 'owner' : 'employee'
  const ownerOnlyRequest = options.view === 'inactive' || options.includeItemId !== undefined
  if (ownerOnlyRequest && role !== 'owner') return { materials: [], products: [], imageUrlsByPath: {}, role }
  if (options.includeItemId && !UUID.test(options.includeItemId)) return { materials: [], products: [], imageUrlsByPath: {}, role }
  const rows = await catalogRows(supabase, options.view === 'inactive', options.includeItemId)
  const materials = rows.filter((row): row is MaterialRow => row.kind === 'material')
  const products = rows.filter((row): row is ProductRow => row.kind === 'product')
  const imagePaths = [...new Set(rows.flatMap((row) => row.image_paths))]
  return { materials, products, imageUrlsByPath: await imageUrlMap(supabase, imagePaths), role }
}

export async function loadCatalog(options: CatalogOptions = {}): Promise<CatalogResult> {
  const staff = await requireStaff()
  return loadCatalogForStaff(staff, options)
}

export async function loadStockSummaryForStaff(staff: CurrentStaff): Promise<StockSummary> {
  const { supabase } = staff
  const [{ data: items, error: itemError }, { data: balances, error: balanceError }] = await Promise.all([
    supabase.from('inventory_items').select('id,kind,name,unit,low_stock_threshold').eq('is_active', true),
    supabase.from('stock_balances').select('item_id,quantity'),
  ])
  if (itemError) throw itemError
  if (balanceError) throw balanceError
  const balanceById = new Map((balances ?? []).map((row: Row) => [str(row.item_id), num(row.quantity)]))
  const lowItems: LowStockItem[] = (items ?? []).flatMap((item: Row) => {
    const quantity = balanceById.get(str(item.id))
    const threshold = num(item.low_stock_threshold)
    return quantity !== undefined && quantity <= threshold ? [{
      id: str(item.id), kind: str(item.kind) === 'material' ? 'material' as const : 'product' as const,
      name: str(item.name), unit: str(item.unit), quantity, low_stock_threshold: threshold,
    }] : []
  })
  return { lowStockCount: lowItems.length, lowItems }
}

export async function loadStockSummary(): Promise<StockSummary> {
  return loadStockSummaryForStaff(await requireStaff())
}

export async function loadHistory(options: HistoryOptions = {}): Promise<HistoryResult> {
  const { supabase } = await requireStaff()
  let query = cursorQuery(supabase.from('inventory_movements')
    .select('id,item_id,item_name_snapshot,unit_snapshot,movement_type,quantity_delta,quantity_after,unit_cost_snapshot,reason,actor_id,created_at,reference_type,reference_id')
    .order('created_at', { ascending: false }).order('id', { ascending: false }), options.cursor)
    .limit(PAGE_SIZE + 1)
  if (options.item_id && UUID.test(options.item_id)) query = query.eq('item_id', options.item_id)
  const { data, error } = await query
  if (error) throw error
  const page = (data ?? []) as Row[]
  const visible = page.slice(0, PAGE_SIZE)
  const actorIds = [...new Set(visible.map((row) => str(row.actor_id)).filter(Boolean))]
  const itemIds = [...new Set(visible.map((row) => str(row.item_id)).filter(Boolean))]
  const [{ data: profiles }, { data: items }] = await Promise.all([
    actorIds.length ? supabase.from('profiles').select('user_id,display_name,email').in('user_id', actorIds) : Promise.resolve({ data: [] }),
    itemIds.length ? supabase.from('inventory_items').select('id,kind').in('id', itemIds) : Promise.resolve({ data: [] }),
  ])
  const people = new Map((profiles ?? []).map((row: Row) => [str(row.user_id), str(row.display_name) || str(row.email)]))
  const kinds = new Map((items ?? []).map((row: Row) => [str(row.id), str(row.kind)]))
  const rows: HistoryRow[] = visible.map((row) => ({
    id: str(row.id), item_id: nullableStr(row.item_id), kind: kinds.get(str(row.item_id)) === 'material' ? 'material' : kinds.get(str(row.item_id)) === 'product' ? 'product' : null,
    item_name_snapshot: nullableStr(row.item_name_snapshot), item_unit_snapshot: nullableStr(row.unit_snapshot),
    movement_type: str(row.movement_type), source_type: nullableStr(row.reference_type), source_id: nullableStr(row.reference_id),
    source_reference: nullableStr(row.reference_id), quantity_delta: num(row.quantity_delta),
    quantity_after: row.quantity_after === null ? null : num(row.quantity_after), cost_per_unit_snapshot: row.unit_cost_snapshot === null ? null : num(row.unit_cost_snapshot),
    reason: nullableStr(row.reason), actor_id: nullableStr(row.actor_id), actor_name: people.get(str(row.actor_id)) || 'Nhân viên', created_at: str(row.created_at),
  }))
  return { rows, nextCursor: page.length > PAGE_SIZE && visible.length ? nextCursor(visible[visible.length - 1]) : null }
}

function localDateStart(date: string) {
  const parsed = new Date(`${date}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) throw new Error('Invalid local date')
  return new Date(`${date}T00:00:00+07:00`).toISOString()
}

export async function loadReceipts(options: ReceiptOptions) {
  const { supabase } = await requireStaff()
  const from = localDateStart(options.from)
  const until = new Date(new Date(localDateStart(options.to)).getTime() + 86_400_000).toISOString()
  if (options.to < options.from) throw new Error('Invalid receipt period')
  const { data: totalsData, error: totalsError } = await supabase.rpc('get_receipt_period_totals', {
    p_from: options.from, p_to: options.to, p_material_id: options.material_id ?? null,
  })
  if (totalsError) throw totalsError
  const rawTotals = (totalsData ?? {}) as Row
  const totals: ReceiptTotals = {
    totalSpend: num(rawTotals.totalSpend), receiptCount: num(rawTotals.receiptCount),
    wasteReceiptCount: num(rawTotals.wasteReceiptCount), photoReceiptCount: num(rawTotals.photoReceiptCount),
    byUnit: Array.isArray(rawTotals.byUnit) ? rawTotals.byUnit.map((unit: Row) => ({
      unit: str(unit.unit), receivedQuantity: num(unit.receivedQuantity), wasteQuantity: num(unit.wasteQuantity),
    })) : [],
  }
  const lineMaterialIds = options.material_id ? [options.material_id] : null
  let cursor = options.cursor
  const matches: ReceiptRow[] = []
  let exhausted = false
  while (matches.length <= PAGE_SIZE && !exhausted) {
    const query = cursorQuery(supabase.from('purchase_receipts')
      .select('id,received_at,created_by,note,image_paths,status')
      .eq('status', 'posted').gte('received_at', from).lt('received_at', until)
      .order('received_at', { ascending: false }).order('id', { ascending: false }), cursor, 'received_at').limit(100)
    const { data, error } = await query
    if (error) throw error
    const page = (data ?? []) as Row[]
    if (page.length < 100) exhausted = true
    if (!page.length) break
    const ids = page.map((row) => str(row.id))
    const { data: linesData, error: linesError } = await supabase.from('purchase_receipt_lines')
      .select('id,receipt_id,material_id,product_name_snapshot,stock_unit_snapshot,purchase_quantity,purchase_unit,conversion_factor,unit_price_purchase,received_quantity_base,unit_cost_base,waste_quantity_base,waste_reason,line_position')
      .in('receipt_id', ids).order('line_position')
    if (linesError) throw linesError
    const linesByReceipt = new Map<string, Row[]>()
    for (const line of (linesData ?? []) as Row[]) {
      const key = str(line.receipt_id)
      linesByReceipt.set(key, [...(linesByReceipt.get(key) ?? []), line])
    }
    const actorIds = [...new Set(page.map((row) => str(row.created_by)).filter(Boolean))]
    const { data: profiles } = actorIds.length ? await supabase.from('profiles').select('user_id,display_name,email').in('user_id', actorIds) : { data: [] }
    const people = new Map((profiles ?? []).map((row: Row) => [str(row.user_id), str(row.display_name) || str(row.email)]))
    const imagePaths = [...new Set(page.flatMap((row) => strings(row.image_paths)))]
    const urls = await imageUrlMap(supabase, imagePaths)
    for (const receipt of page) {
      const lineRows = (linesByReceipt.get(str(receipt.id)) ?? []).filter((line) => !lineMaterialIds || lineMaterialIds.includes(str(line.material_id)))
      const hasWaste = lineRows.some((line) => num(line.waste_quantity_base) > 0)
      const hasPhotos = strings(receipt.image_paths).length > 0
      if (options.material_id && !lineRows.length) continue
      if (options.hasWaste !== undefined && options.hasWaste !== hasWaste) continue
      if (options.hasPhotos !== undefined && options.hasPhotos !== hasPhotos) continue
      matches.push({
        id: str(receipt.id), received_at: str(receipt.received_at), created_by: nullableStr(receipt.created_by),
        creatorName: people.get(str(receipt.created_by)) || 'Nhân viên', note: nullableStr(receipt.note),
        imageUrls: strings(receipt.image_paths).map((path) => urls[path]).filter((url): url is string => Boolean(url)),
        lines: lineRows.map((line) => ({
          line_id: str(line.id), material_id: nullableStr(line.material_id), item_name_snapshot: nullableStr(line.product_name_snapshot),
          item_unit_snapshot: nullableStr(line.stock_unit_snapshot), purchase_quantity: num(line.purchase_quantity),
          purchase_unit: nullableStr(line.purchase_unit), conversion_factor: num(line.conversion_factor),
          unit_price_purchase: num(line.unit_price_purchase), received_quantity_base: num(line.received_quantity_base),
          unit_cost_base: num(line.unit_cost_base), waste_quantity_base: num(line.waste_quantity_base), waste_reason: nullableStr(line.waste_reason),
        })),
      })
      if (matches.length > PAGE_SIZE) break
    }
    cursor = nextCursor(page[page.length - 1])
  }
  const visible = matches.slice(0, PAGE_SIZE)
  return { rows: visible, nextCursor: matches.length > PAGE_SIZE && visible.length ? nextCursor(visible[visible.length - 1] as unknown as Row) : null, totals }
}

export async function loadProductionDefaults(): Promise<ProductionDefaults> {
  const { supabase, profile } = await requireStaff()
  const [{ data: items, error: itemError }, { data: latest, error: latestError }, { data: recipes, error: recipeError }, { data: recipeLines, error: lineError }] = await Promise.all([
    supabase.from('inventory_items').select('id,kind,is_active').eq('kind', 'product').eq('is_active', true),
    supabase.rpc('get_latest_product_materials'),
    profile.role === 'OWNER'
      ? supabase.from('product_recipes').select('id,output_product_id,output_quantity')
      : Promise.resolve({ data: [], error: null }),
    profile.role === 'OWNER'
      ? supabase.from('product_recipe_lines').select('recipe_id,input_product_id,input_name_snapshot,input_unit_snapshot,quantity_per_output')
      : Promise.resolve({ data: [], error: null }),
  ])
  if (itemError) throw itemError
  if (latestError) throw latestError
  if (recipeError) throw recipeError
  if (lineError) throw lineError
  const result: ProductionDefaults = {}
  const materialIds = new Set<string>()
  const { data: materials } = await supabase.from('materials').select('item_id,usage_mode')
  const usage = new Map((materials ?? []).map((row: Row) => [str(row.item_id), str(row.usage_mode)]))
  const activeItems = await catalogRows(supabase, false)
  const activeById = new Map(activeItems.map((row) => [row.id, row]))
  for (const output of (items ?? []) as Row[]) result[str(output.id)] = { source: 'empty', inputs: [], flexible_uses: [], incomplete: false }
  for (const row of (latest ?? []) as Row[]) {
    const outputId = str(row.output_product_id)
    const materialId = str(row.input_product_id)
    if (!result[outputId] || !activeById.has(materialId) || !usage.has(materialId)) continue
    const quantity = num(row.quantity_per_output)
    if (str(row.usage_mode) === 'flexible') result[outputId].flexible_uses.push({ material_id: materialId, quantity_used: quantity, reason: '' })
    else result[outputId].inputs.push({ material_id: materialId, quantity_used: quantity })
    result[outputId].source = 'latest'
    materialIds.add(materialId)
  }
  const recipeById = new Map(((recipes ?? []) as Row[]).map((row) => [str(row.id), row]))
  const recipeHasActive = new Set<string>()
  for (const line of (recipeLines ?? []) as Row[]) {
    const recipe = recipeById.get(str(line.recipe_id))
    if (!recipe) continue
    const outputId = str(recipe.output_product_id)
    const materialId = str(line.input_product_id)
    if (!result[outputId]) continue
    if (!activeById.has(materialId) || usage.get(materialId) !== 'recipe') {
      result[outputId].incomplete = true
      continue
    }
    if (result[outputId].source !== 'latest') {
      result[outputId].source = 'recipe'
      result[outputId].inputs.push({ material_id: materialId, quantity_used: num(line.quantity_per_output) })
    }
    recipeHasActive.add(outputId)
  }
  for (const outputId of Object.keys(result)) {
    if (result[outputId].source === 'empty' && recipeHasActive.has(outputId)) result[outputId].source = 'recipe'
  }
  return result
}

export async function loadRecipes(): Promise<RecipesResult> {
  const { supabase, profile } = await requireStaff()
  if (profile.role !== 'OWNER') throw new Error('Owner role required')
  const [{ data: recipes, error }, { data: items, error: itemError }, { data: lines, error: linesError }] = await Promise.all([
    supabase.from('product_recipes').select('id,output_product_id,output_quantity,updated_at').order('updated_at', { ascending: false }),
    supabase.from('inventory_items').select('id,name,unit,is_active,kind'),
    supabase.from('product_recipe_lines').select('recipe_id,input_product_id,input_name_snapshot,input_unit_snapshot,quantity_per_output'),
  ])
  if (error) throw error
  if (itemError) throw itemError
  if (linesError) throw linesError
  const byId = new Map((items ?? []).map((row: Row) => [str(row.id), row]))
  const allLines = (lines ?? []) as Row[]
  const result = ((recipes ?? []) as Row[]).map((recipe) => {
    const output = byId.get(str(recipe.output_product_id))
    const recipeLines = allLines.filter((line) => str(line.recipe_id) === str(recipe.id))
    return {
      output_product_id: str(recipe.output_product_id), output_product_name: output ? str(output.name) : 'Sản phẩm đã ẩn',
      output_unit: output ? str(output.unit) : '', output_quantity: num(recipe.output_quantity), updated_at: nullableStr(recipe.updated_at),
      inputs: recipeLines.map((line) => {
        const material = byId.get(str(line.input_product_id))
        return { material_id: material && material.kind === 'material' ? str(line.input_product_id) : null,
          name: material ? str(material.name) : str(line.input_name_snapshot) || 'Hàng hóa đã ẩn',
          unit: material ? str(material.unit) : str(line.input_unit_snapshot), quantity_per_output: num(line.quantity_per_output) }
      }),
    }
  })
  return { recipes: result, recipeCount: result.length }
}

export async function loadSales(options: SalesOptions = {}): Promise<SalesResult> {
  const { supabase } = await requireStaff()
  let query = cursorQuery(supabase.from('sales')
    .select('id,sold_at,created_by,note,total_amount,total_cost,gross_profit,status')
    .eq('status', 'posted').order('sold_at', { ascending: false }).order('id', { ascending: false }), options.cursor, 'sold_at')
  if (options.from) query = query.gte('sold_at', localDateStart(options.from))
  if (options.to) query = query.lt('sold_at', new Date(new Date(localDateStart(options.to)).getTime() + 86_400_000).toISOString())
  const { data, error } = await query.limit(PAGE_SIZE + 1)
  if (error) throw error
  const page = (data ?? []) as Row[]
  const visible = page.slice(0, PAGE_SIZE)
  const ids = visible.map((row) => str(row.id))
  const actorIds = [...new Set(visible.map((row) => str(row.created_by)).filter(Boolean))]
  const [{ data: lines, error: lineError }, { data: profiles }] = await Promise.all([
    ids.length ? supabase.from('sale_lines').select('id,sale_id,product_id,product_name_snapshot,unit_snapshot,quantity,unit_price,subtotal,allocated_discount,revenue,unit_cost_snapshot').in('sale_id', ids) : Promise.resolve({ data: [], error: null }),
    actorIds.length ? supabase.from('profiles').select('user_id,display_name,email').in('user_id', actorIds) : Promise.resolve({ data: [] }),
  ])
  if (lineError) throw lineError
  const people = new Map((profiles ?? []).map((row: Row) => [str(row.user_id), str(row.display_name) || str(row.email)]))
  const bySale = new Map<string, Row[]>()
  for (const line of (lines ?? []) as Row[]) bySale.set(str(line.sale_id), [...(bySale.get(str(line.sale_id)) ?? []), line])
  const rows: SaleRow[] = visible.map((sale) => ({
    id: str(sale.id), sold_at: str(sale.sold_at), created_by: nullableStr(sale.created_by), creatorName: people.get(str(sale.created_by)) || 'Nhân viên',
    note: nullableStr(sale.note), total_amount: sale.total_amount === null ? null : num(sale.total_amount),
    total_cost: sale.total_cost === null ? null : num(sale.total_cost), gross_profit: sale.gross_profit === null ? null : num(sale.gross_profit),
    lines: (bySale.get(str(sale.id)) ?? []).map((line) => ({
      line_id: str(line.id), product_id: nullableStr(line.product_id), product_name_snapshot: nullableStr(line.product_name_snapshot),
      product_unit_snapshot: nullableStr(line.unit_snapshot), quantity: num(line.quantity), unit_price: num(line.unit_price),
      subtotal: num(line.subtotal), allocated_discount: num(line.allocated_discount), revenue: num(line.revenue),
      unit_cost_snapshot: line.unit_cost_snapshot === null ? null : num(line.unit_cost_snapshot),
    })),
  }))
  return { rows, nextCursor: page.length > PAGE_SIZE && visible.length ? nextCursor(visible[visible.length - 1]) : null }
}
