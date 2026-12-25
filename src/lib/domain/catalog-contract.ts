/** Shared, serializable boundary for catalog and stock screens. */
export type UUID = string
export type CatalogRole = 'employee' | 'owner'
export type MaterialUsageMode = 'recipe' | 'flexible'
export type ProductUnit = 'bó' | 'giỏ' | 'lẵng' | 'bình' | 'chậu' | 'hộp' | 'set' | 'cái'
export const PRODUCT_UNITS: ProductUnit[] = ['bó', 'giỏ', 'lẵng', 'bình', 'chậu', 'hộp', 'set', 'cái']
export type CatalogView = 'active' | 'inactive'

export type CatalogRowBase = {
  id: UUID; sku: string | null; name: string; category: string; unit: string
  quantity: number; cost_per_unit: number; low_stock_threshold: number
  is_active: boolean; notes: string | null; image_paths: string[]
}
export type MaterialRow = CatalogRowBase & { kind: 'material'; usage_mode: MaterialUsageMode; is_packaging: boolean }
export type ProductRow = CatalogRowBase & { kind: 'product'; price_per_unit: number; is_sellable: boolean }
export type StockRow = MaterialRow | ProductRow
export type CatalogResult = { materials: MaterialRow[]; products: ProductRow[]; imageUrlsByPath: Record<string, string>; role: CatalogRole }
export type CatalogOptions = { view?: CatalogView; includeItemId?: UUID }
export type LowStockItem = Pick<StockRow, 'id' | 'kind' | 'name' | 'unit' | 'quantity' | 'low_stock_threshold'>
export type StockSummary = { lowStockCount: number; lowItems: LowStockItem[] }

export type HistoryOptions = { item_id?: UUID; cursor?: string }
export type HistoryRow = {
  id: UUID; item_id: UUID | null; kind: StockRow['kind'] | null
  item_name_snapshot: string | null; item_unit_snapshot: string | null
  movement_type: string; source_type: string | null; source_id: UUID | null
  source_reference: string | null; quantity_delta: number; quantity_after: number | null
  cost_per_unit_snapshot: number | null; reason: string | null
  actor_id: UUID | null; actor_name: string; created_at: string
}
export type HistoryResult = { rows: HistoryRow[]; nextCursor: string | null }

/** Receipt decimals are strings at the form boundary to preserve precision and blank values. */
export type ReceiptLineInput = {
  line_id: UUID; material_id?: UUID
  new_material?: { name: string; sku?: string | null; category: string; unit: string; usage_mode: MaterialUsageMode; low_stock_threshold: string; notes?: string | null }
  purchase_quantity: string; purchase_unit: string; conversion_factor: string
  unit_price_purchase: string; waste_quantity_base: string; waste_reason: string | null
}
export type ReceiptLineResult = { line_id: UUID; material_id: UUID; quantity_delta: number; quantity_after: number }
export type ReceiptSuccess = { ok: true; receipt_id: UUID; posted_at: string; lines: ReceiptLineResult[]; replayed: boolean }
export type CatalogErrorCode = 'INVALID_LINE' | 'PRICE_BELOW_COST' | 'WRONG_KIND' | 'INACTIVE' | 'DUPLICATE_LINE' | 'DUPLICATE_SKU' | 'FORBIDDEN' | 'INSUFFICIENT_STOCK' | 'KEY_CONFLICT' | 'IMAGE_INVALID' | 'TEMPORARY'
export type ActionFailure = { ok: false; code: CatalogErrorCode; line_id?: UUID; field?: string; message: string; retryable: boolean }
export type ReceiptActionState = { ok: null } | ReceiptSuccess | ActionFailure
export type MutationResult<T> = { ok: true; data: T } | ActionFailure

export type ReceiptOptions = { from: string; to: string; cursor?: string; material_id?: UUID; hasWaste?: boolean; hasPhotos?: boolean }
export type ReceiptHistoryLine = {
  line_id: UUID; material_id: UUID | null; item_name_snapshot: string | null; item_unit_snapshot: string | null
  purchase_quantity: number | null; purchase_unit: string | null; conversion_factor: number | null
  unit_price_purchase: number | null; received_quantity_base: number | null; unit_cost_base: number | null
  waste_quantity_base: number | null; waste_reason: string | null
}
export type ReceiptRow = { id: UUID; received_at: string; created_by: UUID | null; creatorName: string; note: string | null; imageUrls: string[]; lines: ReceiptHistoryLine[] }
export type ReceiptTotals = {
  /** Selected date period and material filter, before waste/photo filters and paging. */
  totalSpend: number; receiptCount: number; wasteReceiptCount: number; photoReceiptCount: number
  byUnit: Array<{ unit: string; receivedQuantity: number; wasteQuantity: number }>
}
export type ReceiptsResult = { rows: ReceiptRow[]; nextCursor: string | null; totals: ReceiptTotals }

export type ProductionUse = { material_id: UUID; quantity_used: number }
export type FlexibleUse = ProductionUse & { reason: string }
export type ProductionDefaults = Record<UUID, { source: 'latest' | 'recipe' | 'empty'; inputs: ProductionUse[]; flexible_uses: FlexibleUse[]; incomplete: boolean }>
export type RecipeSummary = {
  output_product_id: UUID; output_product_name: string; output_unit: string; output_quantity: number
  inputs: Array<{ material_id: UUID | null; name: string; unit: string; quantity_per_output: number }>
  updated_at: string | null
}
export type RecipesResult = { recipes: RecipeSummary[]; recipeCount: number }

export type SalesOptions = { from?: string; to?: string; cursor?: string }
export type SaleHistoryLine = {
  line_id: UUID; product_id: UUID | null; product_name_snapshot: string | null; product_unit_snapshot: string | null
  quantity: number | null; unit_price: number | null; subtotal: number | null; allocated_discount: number | null
  revenue: number | null; unit_cost_snapshot: number | null
}
export type SaleRow = {
  id: UUID; sold_at: string; created_by: UUID | null; creatorName: string; note: string | null
  total_amount: number | null; total_cost: number | null; gross_profit: number | null; lines: SaleHistoryLine[]
}
export type SalesResult = { rows: SaleRow[]; nextCursor: string | null }

export type TestMaterialInput = { name: string; sku?: string; unit?: string; quantity?: number; costPerUnit?: number; usageMode?: MaterialUsageMode }
export type TestProductInput = { name: string; sku?: string; unit?: string; quantity?: number; costPerUnit?: number; pricePerUnit?: number; isSellable?: boolean }
export type CreatedTestItem = { id: UUID; name: string; unit: string }

/** Implementations are server-only; values passed to Client Components stay serializable. */
export interface CatalogLoaders {
  loadCatalog(options?: CatalogOptions): Promise<CatalogResult>
  loadStockSummary(): Promise<StockSummary>
  loadHistory(options?: HistoryOptions): Promise<HistoryResult>
  loadReceipts(options: ReceiptOptions): Promise<ReceiptsResult>
  loadProductionDefaults(): Promise<ProductionDefaults>
  loadRecipes(): Promise<RecipesResult>
  loadSales(options?: SalesOptions): Promise<SalesResult>
}
export interface CatalogActions {
  receiveGoods(previousState: ReceiptActionState, formData: FormData): Promise<ReceiptActionState>
  saveMaterial(formData: FormData): Promise<MutationResult<{ id: UUID }>>
  saveProduct(formData: FormData): Promise<MutationResult<{ id: UUID }>>
  saveProductRecipe(formData: FormData): Promise<MutationResult<{ id: UUID }>>
  addProduct(formData: FormData): Promise<MutationResult<{ id: UUID }>>
  completeSale(formData: FormData): Promise<MutationResult<{ id: UUID }>>
  makeAndSellProduct(formData: FormData): Promise<MutationResult<{ id: UUID }>>
  saveProductImages(formData: FormData): Promise<MutationResult<null>>
  setInventoryItemActive(formData: FormData): Promise<MutationResult<null>>
  recordStockAdjustment(formData: FormData): Promise<MutationResult<{ id: UUID }>>
  recordFlexibleUse(formData: FormData): Promise<MutationResult<{ id: UUID }>>
  setFlexibleMaterialQuantity(formData: FormData): Promise<MutationResult<{ id: UUID }>>
}

export type CatalogFixtureName = 'empty-stock' | 'employee' | 'owner' | 'mixed-receipt' | 'duplicate-sku' | 'stale-item' | 'failed-submission' | 'retry' | 'full-lifecycle'
export type CatalogFixture = {
  name: CatalogFixtureName; role: CatalogRole; catalog: CatalogResult; receiptState: ReceiptActionState
  requestedItemId?: UUID; expectedErrorCode?: CatalogErrorCode
  history: HistoryResult; receipts: ReceiptsResult; productionDefaults: ProductionDefaults
  recipes: RecipesResult; sales: SalesResult
}
