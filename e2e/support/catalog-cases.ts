import type {
  CatalogFixture,
  CatalogFixtureName,
  CatalogResult,
  HistoryResult,
  MaterialRow,
  ProductRow,
  ReceiptActionState,
  ReceiptsResult,
  RecipesResult,
  ProductionDefaults,
  SalesResult,
} from '@/lib/domain/catalog-contract'

export const catalogFixtureIds = {
  materialRose: '11111111-1111-4111-8111-111111111111',
  materialWrap: '22222222-2222-4222-8222-222222222222',
  productBouquet: '33333333-3333-4333-8333-333333333333',
  receiptMixed: '44444444-4444-4444-8444-444444444444',
  receiptLineRose: '55555555-5555-4555-8555-555555555555',
  receiptLineWrap: '66666666-6666-4666-8666-666666666666',
  userOwner: '77777777-7777-4777-8777-777777777777',
  userEmployee: '88888888-8888-4888-8888-888888888888',
} as const

export const catalogFixtureDate = '2026-12-23T00:00:00+07:00'

const rose: MaterialRow = {
  id: catalogFixtureIds.materialRose, kind: 'material', sku: 'M-ROSE', name: 'Hồng Đà Lạt', category: 'Hoa',
  unit: 'cành', quantity: 10, cost_per_unit: 5000, usage_mode: 'recipe', is_packaging: false, low_stock_threshold: 4,
  is_active: true, notes: null, image_paths: [],
}
const wrap: MaterialRow = {
  id: catalogFixtureIds.materialWrap, kind: 'material', sku: 'M-WRAP', name: 'Giấy gói kraft', category: 'Giấy gói',
  unit: 'tờ', quantity: 0, cost_per_unit: 2000, usage_mode: 'flexible', is_packaging: true, low_stock_threshold: 5,
  is_active: true, notes: null, image_paths: [],
}
const bouquet: ProductRow = {
  id: catalogFixtureIds.productBouquet, kind: 'product', sku: 'P-DAILY', name: 'Bó hoa Sớm mai', category: 'Bó hoa',
  unit: 'bó', quantity: 0, cost_per_unit: 0, price_per_unit: 50000, is_sellable: true,
  low_stock_threshold: 0, is_active: true, notes: null, image_paths: [],
}

const emptyReceipts: ReceiptsResult = {
  rows: [], nextCursor: null,
  totals: { totalSpend: 0, receiptCount: 0, wasteReceiptCount: 0, photoReceiptCount: 0, byUnit: [] },
}
const noHistory: HistoryResult = { rows: [], nextCursor: null }
const noRecipes: RecipesResult = { recipes: [], recipeCount: 0 }
const noDefaults: ProductionDefaults = {}
const noSales: SalesResult = { rows: [], nextCursor: null }

function catalog(role: CatalogResult['role'], materials: MaterialRow[], products: ProductRow[] = []): CatalogResult {
  return { materials, products, imageUrlsByPath: {}, role }
}

function emptyCase(name: CatalogFixtureName, role: CatalogResult['role']): CatalogFixture {
  return {
    name, role, catalog: catalog(role, []), receiptState: { ok: null }, history: noHistory,
    receipts: emptyReceipts, productionDefaults: noDefaults, recipes: noRecipes, sales: noSales,
  }
}

/** Deterministic, DB-free preview inputs. Dates and IDs intentionally stay fixed. */
export function createCatalogCase(name: CatalogFixtureName): CatalogFixture {
  if (name === 'empty-stock') return emptyCase(name, 'employee')
  if (name === 'employee' || name === 'owner') {
    const role = name
    return { ...emptyCase(name, role), catalog: catalog(role, [rose, wrap], [bouquet]) }
  }
  if (name === 'stale-item') return {
    ...emptyCase(name, 'employee'), requestedItemId: catalogFixtureIds.materialRose, expectedErrorCode: 'INACTIVE',
    receiptState: { ok: false, code: 'INACTIVE', line_id: catalogFixtureIds.receiptLineRose, field: 'material_id', message: 'Mặt hàng không còn hoạt động.', retryable: false },
  }
  if (name === 'duplicate-sku' || name === 'failed-submission') {
    const failed: ReceiptActionState = {
      ok: false, code: 'DUPLICATE_SKU', line_id: catalogFixtureIds.receiptLineWrap,
      field: 'new_material.sku', message: 'Mã hàng đã được sử dụng.', retryable: false,
    }
    return { ...emptyCase(name, 'owner'), catalog: catalog('owner', [rose], [bouquet]), receiptState: failed }
  }
  if (name === 'retry') {
    return {
      ...emptyCase(name, 'employee'), catalog: catalog('employee', [rose], [bouquet]),
      receiptState: { ok: true, receipt_id: catalogFixtureIds.receiptMixed, posted_at: catalogFixtureDate, replayed: true, lines: [
        { line_id: catalogFixtureIds.receiptLineRose, material_id: catalogFixtureIds.materialRose, quantity_delta: 10, quantity_after: 20 },
        { line_id: catalogFixtureIds.receiptLineWrap, material_id: catalogFixtureIds.materialWrap, quantity_delta: 4, quantity_after: 4 },
      ] },
    }
  }
  const completed: ReceiptActionState = {
    ok: true, receipt_id: catalogFixtureIds.receiptMixed, posted_at: catalogFixtureDate, replayed: false, lines: [
      { line_id: catalogFixtureIds.receiptLineRose, material_id: catalogFixtureIds.materialRose, quantity_delta: 10, quantity_after: 20 },
      { line_id: catalogFixtureIds.receiptLineWrap, material_id: catalogFixtureIds.materialWrap, quantity_delta: 4, quantity_after: 4 },
    ],
  }
  return {
    ...emptyCase(name, 'owner'),
    catalog: catalog('owner', [{ ...rose, quantity: 20, cost_per_unit: 6500 }, { ...wrap, quantity: 4 }], [{ ...bouquet, quantity: 1, cost_per_unit: 15000 }]),
    receiptState: completed,
    receipts: {
      rows: [{
        id: catalogFixtureIds.receiptMixed, received_at: catalogFixtureDate,
        created_by: catalogFixtureIds.userOwner, creatorName: 'Chủ tiệm', note: 'Phiếu nhập mẫu', imageUrls: [],
        lines: [
          { line_id: catalogFixtureIds.receiptLineRose, material_id: catalogFixtureIds.materialRose, item_name_snapshot: 'Hồng Đà Lạt', item_unit_snapshot: 'cành', purchase_quantity: 2, purchase_unit: 'bó', conversion_factor: 5, unit_price_purchase: 40000, received_quantity_base: 10, unit_cost_base: 8000, waste_quantity_base: 0, waste_reason: null },
          { line_id: catalogFixtureIds.receiptLineWrap, material_id: catalogFixtureIds.materialWrap, item_name_snapshot: 'Giấy gói kraft', item_unit_snapshot: 'tờ', purchase_quantity: 4, purchase_unit: 'tờ', conversion_factor: 1, unit_price_purchase: 2000, received_quantity_base: 4, unit_cost_base: 2000, waste_quantity_base: 0, waste_reason: null },
        ],
      }], nextCursor: null,
      totals: { totalSpend: 88000, receiptCount: 1, wasteReceiptCount: 0, photoReceiptCount: 0, byUnit: [{ unit: 'cành', receivedQuantity: 10, wasteQuantity: 0 }, { unit: 'tờ', receivedQuantity: 4, wasteQuantity: 0 }] },
    },
    productionDefaults: { [catalogFixtureIds.productBouquet]: { source: 'recipe', inputs: [{ material_id: catalogFixtureIds.materialRose, quantity_used: 4 }], flexible_uses: [{ material_id: catalogFixtureIds.materialWrap, quantity_used: 2, reason: 'Bọc thành phẩm' }], incomplete: false } },
    recipes: { recipes: [{ output_product_id: catalogFixtureIds.productBouquet, output_product_name: 'Bó hoa Sớm mai', output_unit: 'bó', output_quantity: 1, inputs: [{ material_id: catalogFixtureIds.materialRose, name: 'Hồng Đà Lạt', unit: 'cành', quantity_per_output: 4 }], updated_at: catalogFixtureDate }], recipeCount: 1 },
    sales: { rows: [{ id: '99999999-9999-4999-8999-999999999999', sold_at: catalogFixtureDate, created_by: catalogFixtureIds.userEmployee, creatorName: 'Nhân viên', note: null, total_amount: 50000, total_cost: 15000, gross_profit: 35000, lines: [{ line_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', product_id: catalogFixtureIds.productBouquet, product_name_snapshot: 'Bó hoa Sớm mai', product_unit_snapshot: 'bó', quantity: 1, unit_price: 50000, subtotal: 50000, allocated_discount: 0, revenue: 50000, unit_cost_snapshot: 15000 }] }], nextCursor: null },
  }
}

export const catalogCaseNames: readonly CatalogFixtureName[] = [
  'empty-stock', 'employee', 'owner', 'mixed-receipt', 'duplicate-sku', 'stale-item', 'failed-submission', 'retry', 'full-lifecycle',
]

export function createCatalogCases(): Record<CatalogFixtureName, CatalogFixture> {
  return Object.fromEntries(catalogCaseNames.map((name) => [name, createCatalogCase(name)])) as Record<CatalogFixtureName, CatalogFixture>
}
