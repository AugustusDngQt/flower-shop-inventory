'use client'

import { createUUID } from '@/lib/client/uuid'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { MediaFilesUploader } from '@/components/media/catalog-image-field'
import { isUuid, normalizeSkuValue, parseStrictDecimal, roundScale, shortReferenceId } from '@/lib/client/catalog-errors'
import type {
  ActionFailure,
  CatalogActions,
  CatalogFixtureName,
  CatalogRole,
  HistoryOptions,
  HistoryResult,
  HistoryRow,
  MaterialRow,
  ProductRow,
  ProductionDefaults,
  ReceiptActionState,
  ReceiptLineInput,
  ReceiptLineResult,
  ReceiptOptions,
  ReceiptRow,
  ReceiptsResult,
  ReceiptTotals,
  RecipesResult,
  SaleRow,
  SalesOptions,
  SalesResult,
  StockSummary,
  UUID,
} from '@/lib/domain/catalog-contract'
import { MEDIA_IMAGE_EXTENSIONS, type MediaImageEntity } from '@/lib/domain/media-images'
import { catalogCaseNames, createCatalogCase } from '../../../support/catalog-cases'

declare global {
  interface Window {
    __previewControls?: {
      setSimulateTemporaryError: (value: boolean) => void
      setIsLoadingPreview: (value: boolean) => void
      selectCase: (name: CatalogFixtureName) => void
      setRole: (role: CatalogRole) => void
      resetCase: () => void
    }
  }
}

type CommittedReceipt = {
  fingerprint: string
  result: Extract<ReceiptActionState, { ok: true }>
}

type PreviewContextValue = {
  caseName: CatalogFixtureName
  availableCases: readonly CatalogFixtureName[]
  selectCase: (name: CatalogFixtureName) => void
  resetCase: () => void
  role: CatalogRole
  setRole: (role: CatalogRole) => void
  isLoadingPreview: boolean
  setIsLoadingPreview: (loading: boolean) => void
  simulateTemporaryError: boolean
  setSimulateTemporaryError: (enabled: boolean) => void
  materials: MaterialRow[]
  products: ProductRow[]
  imageUrlsByPath: Record<string, string>
  receiptState: ReceiptActionState
  requestedItemId?: UUID
  receipts: ReceiptsResult
  history: HistoryResult
  productionDefaults: ProductionDefaults
  recipes: RecipesResult
  sales: SalesResult
  stockSummary: StockSummary
  actions: CatalogActions
  loadReceipts: (options: ReceiptOptions) => Promise<ReceiptsResult>
  loadHistory: (options: HistoryOptions) => Promise<HistoryResult>
  loadMaterialHistory: (materialId: UUID) => Promise<HistoryRow[]>
  loadSales: (options: SalesOptions) => Promise<SalesResult>
  onDiscardMediaImage: (key: string) => Promise<boolean>
  onUploadMediaFiles: MediaFilesUploader
}

const PreviewContext = createContext<PreviewContextValue | null>(null)

function fail(
  code: ActionFailure['code'],
  message: string,
  extra?: Partial<Omit<ActionFailure, 'ok' | 'code' | 'message'>>,
): ActionFailure {
  return { ok: false, code, message, retryable: code === 'TEMPORARY', ...extra }
}

function computeReceiptTotals(rows: ReceiptRow[]): ReceiptTotals {
  let totalSpend = 0
  let wasteReceiptCount = 0
  let photoReceiptCount = 0
  const byUnitMap = new Map<string, { receivedQuantity: number; wasteQuantity: number }>()

  for (const r of rows) {
    if (r.imageUrls.length > 0) photoReceiptCount += 1
    let receiptHasWaste = false
    for (const l of r.lines) {
      const qty = l.purchase_quantity ?? 0
      const price = l.unit_price_purchase ?? 0
      totalSpend = roundScale(totalSpend + qty * price, 2)
      const unit = l.item_unit_snapshot ?? ''
      if (unit) {
        const cur = byUnitMap.get(unit) ?? { receivedQuantity: 0, wasteQuantity: 0 }
        cur.receivedQuantity = roundScale(cur.receivedQuantity + (l.received_quantity_base ?? 0), 3)
        cur.wasteQuantity = roundScale(cur.wasteQuantity + (l.waste_quantity_base ?? 0), 3)
        byUnitMap.set(unit, cur)
      }
      if ((l.waste_quantity_base ?? 0) > 0) receiptHasWaste = true
    }
    if (receiptHasWaste) wasteReceiptCount += 1
  }

  return {
    totalSpend,
    receiptCount: rows.length,
    wasteReceiptCount,
    photoReceiptCount,
    byUnit: Array.from(byUnitMap.entries()).map(([unit, v]) => ({ unit, ...v })),
  }
}

const PREVIEW_CASE_STORAGE_KEY = 'catalog-preview-case'
const PREVIEW_ROLE_STORAGE_KEY = 'catalog-preview-role-v2'

export function PreviewStoreProvider({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient())
  const [caseName, setCaseName] = useState<CatalogFixtureName>('owner')
  const [role, setRoleState] = useState<CatalogRole>('owner')
  const [isLoadingPreview, setIsLoadingPreview] = useState(false)
  const [simulateTemporaryError, setSimulateTemporaryError] = useState(false)

  const [materials, setMaterials] = useState<MaterialRow[]>(() => createCatalogCase('owner').catalog.materials)
  const [products, setProducts] = useState<ProductRow[]>(() => createCatalogCase('owner').catalog.products)
  const [imageUrlsByPath, setImageUrlsByPath] = useState<Record<string, string>>(
    () => createCatalogCase('owner').catalog.imageUrlsByPath,
  )
  const [receiptState, setReceiptState] = useState<ReceiptActionState>({ ok: null })
  const [requestedItemId, setRequestedItemId] = useState<UUID | undefined>(undefined)
  const [receiptRows, setReceiptRows] = useState<ReceiptRow[]>(() => createCatalogCase('owner').receipts.rows)
  const [historyRows, setHistoryRows] = useState<HistoryRow[]>(() => createCatalogCase('owner').history.rows)
  const [productionDefaults, setProductionDefaults] = useState<ProductionDefaults>(
    () => createCatalogCase('owner').productionDefaults,
  )
  const [recipes, setRecipes] = useState<RecipesResult>(() => createCatalogCase('owner').recipes)
  const [saleRows, setSaleRows] = useState<SaleRow[]>(() => createCatalogCase('owner').sales.rows)
  const [committedReceipts, setCommittedReceipts] = useState<Record<string, CommittedReceipt>>({})
  const [committedActionKeys, setCommittedActionKeys] = useState<Record<string, UUID>>({})

  const loadFromFixture = useCallback((name: CatalogFixtureName, overrideRole?: CatalogRole) => {
    const fixture = createCatalogCase(name)
    const effectiveRole = overrideRole ?? fixture.role
    setCaseName(name)
    setRoleState(effectiveRole)
    setMaterials(fixture.catalog.materials)
    setProducts(fixture.catalog.products)
    setImageUrlsByPath(fixture.catalog.imageUrlsByPath)
    setReceiptState(fixture.receiptState)
    setRequestedItemId(fixture.requestedItemId)
    setReceiptRows(fixture.receipts.rows)
    setHistoryRows(fixture.history.rows)
    setProductionDefaults(fixture.productionDefaults)
    setRecipes(fixture.recipes)
    setSaleRows(fixture.sales.rows)
    setCommittedReceipts({})
    setCommittedActionKeys({})
    setSimulateTemporaryError(false)
    setIsLoadingPreview(false)
    try {
      window.sessionStorage.setItem(PREVIEW_CASE_STORAGE_KEY, name)
      window.sessionStorage.setItem(PREVIEW_ROLE_STORAGE_KEY, effectiveRole)
    } catch {
      // Ignore storage access errors in private contexts.
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    queueMicrotask(() => {
      if (cancelled) return
      try {
        const urlCase = new URLSearchParams(window.location.search).get('case') as CatalogFixtureName | null
        const savedCase = window.sessionStorage.getItem(PREVIEW_CASE_STORAGE_KEY) as CatalogFixtureName | null
        const savedRole = window.sessionStorage.getItem(PREVIEW_ROLE_STORAGE_KEY) as CatalogRole | null
        const targetCase = urlCase && catalogCaseNames.includes(urlCase)
          ? urlCase
          : savedCase && catalogCaseNames.includes(savedCase)
            ? savedCase
            : null
        if (targetCase) {
          loadFromFixture(
            targetCase,
            !urlCase && (savedRole === 'owner' || savedRole === 'employee') ? savedRole : undefined,
          )
        } else if (savedRole === 'owner' || savedRole === 'employee') {
          setRoleState(savedRole)
        }
      } catch {
        // Ignore storage errors.
      }
    })
    return () => {
      cancelled = true
    }
  }, [loadFromFixture])

  const setRole = useCallback((nextRole: CatalogRole) => {
    setRoleState(nextRole)
    try {
      window.sessionStorage.setItem(PREVIEW_ROLE_STORAGE_KEY, nextRole)
    } catch {
      // Ignore storage errors.
    }
  }, [])

  const selectCase = useCallback((name: CatalogFixtureName) => loadFromFixture(name), [loadFromFixture])
  const resetCase = useCallback(() => loadFromFixture(caseName), [caseName, loadFromFixture])

  useEffect(() => {
    window.__previewControls = {
      setSimulateTemporaryError,
      setIsLoadingPreview,
      selectCase,
      setRole,
      resetCase,
    }
    return () => {
      delete window.__previewControls
    }
  }, [resetCase, selectCase, setRole])

  const actorName = role === 'owner' ? 'Chủ tiệm Minh Anh' : 'Nhân viên Thanh Hương'
  const actorId = role === 'owner' ? '77777777-7777-4777-8777-777777777777' : '88888888-8888-4888-8888-888888888888'

  const receiveGoods = useCallback<CatalogActions['receiveGoods']>(
    async (_prev, formData) => {
      const key = String(formData.get('idempotency_key') ?? '').trim()
      const receivedDate = String(formData.get('received_at') ?? '').trim()
      const note = String(formData.get('note') ?? '').trim() || null
      let imagePaths: string[] = []
      try {
        const parsed = JSON.parse(String(formData.get('image_paths') ?? '[]'))
        imagePaths = Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
      } catch {
        return fail('IMAGE_INVALID', 'Danh sách ảnh đính kèm không hợp lệ.')
      }
      let lines: ReceiptLineInput[] = []
      try {
        const parsed = JSON.parse(String(formData.get('lines') ?? '[]'))
        if (!Array.isArray(parsed)) throw new Error('bad')
        lines = parsed as ReceiptLineInput[]
      } catch {
        return fail('INVALID_LINE', 'Dữ liệu dòng nhập không hợp lệ.')
      }

      if (!isUuid(key)) return fail('INVALID_LINE', 'Thiếu khóa gửi hợp lệ.')
      if (!/^\d{4}-\d{2}-\d{2}$/.test(receivedDate)) {
        return fail('INVALID_LINE', 'Ngày nhập không hợp lệ.', { field: 'received_at' })
      }
      if (!lines.length) return fail('INVALID_LINE', 'Cần ít nhất 1 dòng hàng hóa.')

      const fingerprint = JSON.stringify({ receivedDate, note, imagePaths, lines })
      const committed = committedReceipts[key]
      if (committed) {
        if (committed.fingerprint === fingerprint) {
          return { ...committed.result, replayed: true }
        }
        return fail(
          'KEY_CONFLICT',
          'Mã gửi này đã được dùng cho một nội dung phiếu khác. Tạo mã gửi mới trước khi gửi thay đổi.',
        )
      }

      if (simulateTemporaryError) {
        return fail(
          'TEMPORARY',
          'Kết nối tạm thời gián đoạn trước khi nhận xác nhận. Thử gửi lại với cùng mã phiếu để tránh ghi trùng.',
        )
      }

      const seenLineIds = new Set<string>()
      const seenNewSkus = new Set<string>()

      for (const line of lines) {
        if (!isUuid(line.line_id)) {
          return fail('INVALID_LINE', 'Mã dòng không hợp lệ.')
        }
        if (seenLineIds.has(line.line_id)) {
          return fail('DUPLICATE_LINE', 'Phát hiện trùng mã dòng trong phiếu nhập.', { line_id: line.line_id })
        }
        seenLineIds.add(line.line_id)

        const hasExisting = Boolean(line.material_id?.trim())
        const hasNew = Boolean(line.new_material)
        if (hasExisting === hasNew) {
          return fail('INVALID_LINE', 'Mỗi dòng phải chọn hàng hóa có sẵn hoặc tạo mới.', {
            line_id: line.line_id,
            field: 'material_id',
          })
        }

        if (line.material_id) {
          if (products.some((p) => p.id === line.material_id)) {
            return fail('WRONG_KIND', 'Thành phẩm không thể nhập qua phiếu nhập hàng.', {
              line_id: line.line_id,
              field: 'material_id',
            })
          }
          const mat = materials.find((m) => m.id === line.material_id)
          if (!mat) {
            return fail('INVALID_LINE', 'Hàng hóa không tồn tại.', {
              line_id: line.line_id,
              field: 'material_id',
            })
          }
          if (!mat.is_active) {
            return fail('INACTIVE', `Hàng hóa "${mat.name}" đã ngừng hoạt động.`, {
              line_id: line.line_id,
              field: 'material_id',
            })
          }
        } else if (line.new_material) {
          if (!line.new_material.name.trim()) {
            return fail('INVALID_LINE', 'Tên hàng hóa mới không được để trống.', {
              line_id: line.line_id,
              field: 'new_material.name',
            })
          }
          if (!line.new_material.unit.trim()) {
            return fail('INVALID_LINE', 'Đơn vị lưu kho không được để trống.', {
              line_id: line.line_id,
              field: 'new_material.unit',
            })
          }
          const thr = parseStrictDecimal(line.new_material.low_stock_threshold)
          if (!Number.isFinite(thr) || thr < 0) {
            return fail('INVALID_LINE', 'Ngưỡng cảnh báo không hợp lệ.', {
              line_id: line.line_id,
              field: 'new_material.low_stock_threshold',
            })
          }
          const sku = normalizeSkuValue(line.new_material.sku)
          if (sku) {
            const existsInCatalog =
              materials.some((m) => normalizeSkuValue(m.sku) === sku) ||
              products.some((p) => normalizeSkuValue(p.sku) === sku)
            if (existsInCatalog || seenNewSkus.has(sku)) {
              return fail('DUPLICATE_SKU', `Mã SKU "${sku}" đã tồn tại trên hệ thống.`, {
                line_id: line.line_id,
                field: 'new_material.sku',
              })
            }
            seenNewSkus.add(sku)
          }
        }

        const qty = parseStrictDecimal(line.purchase_quantity)
        const factor = parseStrictDecimal(line.conversion_factor)
        const price = parseStrictDecimal(line.unit_price_purchase)
        const waste = parseStrictDecimal(line.waste_quantity_base || '0')

        if (!Number.isFinite(qty) || qty <= 0) {
          return fail('INVALID_LINE', 'Số lượng nhập phải lớn hơn 0.', {
            line_id: line.line_id,
            field: 'purchase_quantity',
          })
        }
        if (!line.purchase_unit.trim()) {
          return fail('INVALID_LINE', 'Đơn vị mua không được để trống.', {
            line_id: line.line_id,
            field: 'purchase_unit',
          })
        }
        if (!Number.isFinite(factor) || factor <= 0) {
          return fail('INVALID_LINE', 'Hệ số quy đổi phải lớn hơn 0.', {
            line_id: line.line_id,
            field: 'conversion_factor',
          })
        }
        const converted = roundScale(qty * factor, 3)
        if (converted <= 0) {
          return fail('INVALID_LINE', 'Số lượng quy đổi làm tròn bằng 0.', {
            line_id: line.line_id,
            field: 'conversion_factor',
          })
        }
        if (!Number.isFinite(price) || price < 0) {
          return fail('INVALID_LINE', 'Đơn giá mua không được âm.', {
            line_id: line.line_id,
            field: 'unit_price_purchase',
          })
        }
        if (!Number.isFinite(waste) || waste < 0) {
          return fail('INVALID_LINE', 'Hao hụt không hợp lệ.', {
            line_id: line.line_id,
            field: 'waste_quantity_base',
          })
        }
        if (waste > 0) {
          if (role !== 'owner') {
            return fail('FORBIDDEN', 'Chỉ chủ tiệm mới được ghi hao hụt khi nhận hàng.', {
              line_id: line.line_id,
              field: 'waste_quantity_base',
            })
          }
          if (waste > converted) {
            return fail('INVALID_LINE', 'Hao hụt không được vượt quá số lượng quy đổi.', {
              line_id: line.line_id,
              field: 'waste_quantity_base',
            })
          }
          if (!line.waste_reason?.trim()) {
            return fail('INVALID_LINE', 'Cần nhập lý do khi có hàng hỏng.', {
              line_id: line.line_id,
              field: 'waste_reason',
            })
          }
        }
      }

      const nextMaterials = materials.map((m) => ({ ...m }))
      const resolvedLineMaterials = new Map<string, MaterialRow>()
      const aggregates = new Map<string, { grossQty: number; grossValue: number; wasteQty: number }>()

      for (const line of lines) {
        let mat: MaterialRow
        if (line.material_id) {
          mat = nextMaterials.find((m) => m.id === line.material_id)!
        } else {
          const nm = line.new_material!
          mat = {
            id: createUUID(),
            kind: 'material',
            sku: normalizeSkuValue(nm.sku),
            name: nm.name.trim(),
            category: nm.category.trim() || 'Khác',
            unit: nm.unit.trim(),
            quantity: 0,
            cost_per_unit: 0,
            usage_mode: nm.usage_mode,
            low_stock_threshold: roundScale(parseStrictDecimal(nm.low_stock_threshold), 3),
            is_active: true,
            notes: nm.notes?.trim() || null,
            image_paths: [],
          }
          nextMaterials.push(mat)
        }
        resolvedLineMaterials.set(line.line_id, mat)

        const qty = parseStrictDecimal(line.purchase_quantity)
        const factor = parseStrictDecimal(line.conversion_factor)
        const price = parseStrictDecimal(line.unit_price_purchase)
        const waste = roundScale(parseStrictDecimal(line.waste_quantity_base || '0'), 3)
        const gross = roundScale(qty * factor, 3)
        const val = roundScale(qty * price, 2)
        const cur = aggregates.get(mat.id) ?? { grossQty: 0, grossValue: 0, wasteQty: 0 }
        cur.grossQty = roundScale(cur.grossQty + gross, 3)
        cur.grossValue = roundScale(cur.grossValue + val, 2)
        cur.wasteQty = roundScale(cur.wasteQty + waste, 3)
        aggregates.set(mat.id, cur)
      }

      const avgCostByMat = new Map<string, number>()
      const finalBalanceByMat = new Map<string, number>()
      for (const [matId, agg] of aggregates) {
        const mat = nextMaterials.find((m) => m.id === matId)!
        const openingVal = mat.quantity * mat.cost_per_unit
        const denom = mat.quantity + agg.grossQty
        const avg = denom > 0 ? roundScale((openingVal + agg.grossValue) / denom, 4) : 0
        mat.quantity = roundScale(mat.quantity + agg.grossQty - agg.wasteQty, 3)
        mat.cost_per_unit = avg
        avgCostByMat.set(matId, avg)
        finalBalanceByMat.set(matId, mat.quantity)
      }

      const receiptId = createUUID()
      const postedAt = `${receivedDate}T09:30:00+07:00`
      const lineResults: ReceiptLineResult[] = []
      const receiptHistoryLines: ReceiptRow['lines'] = []
      const newHistoryRows: HistoryRow[] = []

      for (const line of lines) {
        const mat = resolvedLineMaterials.get(line.line_id)!
        const qty = parseStrictDecimal(line.purchase_quantity)
        const factor = parseStrictDecimal(line.conversion_factor)
        const price = parseStrictDecimal(line.unit_price_purchase)
        const waste = roundScale(parseStrictDecimal(line.waste_quantity_base || '0'), 3)
        const gross = roundScale(qty * factor, 3)
        const unitCostBase = gross > 0 ? roundScale((qty * price) / gross, 4) : 0
        const netDelta = roundScale(gross - waste, 3)
        const finalQty = finalBalanceByMat.get(mat.id) ?? mat.quantity

        lineResults.push({
          line_id: line.line_id,
          material_id: mat.id,
          quantity_delta: netDelta,
          quantity_after: finalQty,
        })

        receiptHistoryLines.push({
          line_id: line.line_id,
          material_id: mat.id,
          item_name_snapshot: mat.name,
          item_unit_snapshot: mat.unit,
          purchase_quantity: qty,
          purchase_unit: line.purchase_unit.trim(),
          conversion_factor: factor,
          unit_price_purchase: price,
          received_quantity_base: gross,
          unit_cost_base: unitCostBase,
          waste_quantity_base: waste,
          waste_reason: line.waste_reason?.trim() || null,
        })

        newHistoryRows.push({
          id: createUUID(),
          item_id: mat.id,
          kind: 'material',
          item_name_snapshot: mat.name,
          item_unit_snapshot: mat.unit,
          movement_type: 'receipt',
          source_type: 'receipt',
          source_id: receiptId,
          source_reference: `PN-${shortReferenceId(receiptId)}`,
          quantity_delta: gross,
          quantity_after: finalQty,
          cost_per_unit_snapshot: unitCostBase,
          reason: note,
          actor_id: actorId,
          actor_name: actorName,
          created_at: postedAt,
        })
      }

      for (const line of lines) {
        const waste = roundScale(parseStrictDecimal(line.waste_quantity_base || '0'), 3)
        if (waste <= 0) continue
        const mat = resolvedLineMaterials.get(line.line_id)!
        newHistoryRows.push({
          id: createUUID(),
          item_id: mat.id,
          kind: 'material',
          item_name_snapshot: mat.name,
          item_unit_snapshot: mat.unit,
          movement_type: 'waste',
          source_type: 'receipt',
          source_id: receiptId,
          source_reference: `PN-${shortReferenceId(receiptId)}`,
          quantity_delta: -waste,
          quantity_after: finalBalanceByMat.get(mat.id) ?? mat.quantity,
          cost_per_unit_snapshot: avgCostByMat.get(mat.id) ?? mat.cost_per_unit,
          reason: line.waste_reason?.trim() || null,
          actor_id: actorId,
          actor_name: actorName,
          created_at: postedAt,
        })
      }

      const newReceiptRow: ReceiptRow = {
        id: receiptId,
        received_at: postedAt,
        created_by: actorId,
        creatorName: actorName,
        note,
        imageUrls: imagePaths.map((p) => imageUrlsByPath[p] ?? '').filter(Boolean),
        lines: receiptHistoryLines,
      }

      const result: Extract<ReceiptActionState, { ok: true }> = {
        ok: true,
        receipt_id: receiptId,
        posted_at: postedAt,
        lines: lineResults,
        replayed: false,
      }

      setMaterials(nextMaterials)
      setReceiptRows((curr) => [newReceiptRow, ...curr])
      setHistoryRows((curr) => [...newHistoryRows, ...curr])
      setCommittedReceipts((curr) => ({ ...curr, [key]: { fingerprint, result } }))
      setReceiptState(result)

      return result
    },
    [actorId, actorName, committedReceipts, imageUrlsByPath, materials, products, role, simulateTemporaryError],
  )

  const saveMaterial = useCallback<CatalogActions['saveMaterial']>(
    async (formData) => {
      if (role !== 'owner') return fail('FORBIDDEN', 'Chỉ chủ tiệm mới có quyền lưu thông tin hàng hóa.')
      const id = String(formData.get('id') ?? '').trim() || null
      const name = String(formData.get('name') ?? '').trim()
      const sku = normalizeSkuValue(String(formData.get('sku') ?? ''))
      const category = String(formData.get('category') ?? '').trim() || 'Khác'
      const unit = String(formData.get('unit') ?? '').trim()
      const usageMode = String(formData.get('usage_mode') ?? '').trim()
      const isPackaging = String(formData.get('is_packaging') ?? 'false') === 'true'
      const threshold = parseStrictDecimal(String(formData.get('low_stock_threshold') ?? '0'))
      const notes = String(formData.get('notes') ?? '').trim() || null
      let imagePaths: string[] = []
      try {
        const parsed = JSON.parse(String(formData.get('image_paths') ?? '[]'))
        imagePaths = Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
      } catch {
        return fail('IMAGE_INVALID', 'Danh sách ảnh không hợp lệ.')
      }

      if (!name) return fail('INVALID_LINE', 'Tên hàng hóa không được để trống.', { field: 'name' })
      if (!unit) return fail('INVALID_LINE', 'Đơn vị lưu kho không được để trống.', { field: 'unit' })
      if (usageMode !== 'recipe' && usageMode !== 'flexible') {
        return fail('INVALID_LINE', 'Chế độ sử dụng không hợp lệ.', { field: 'usage_mode' })
      }
      if (isPackaging && usageMode !== 'flexible') return fail('INVALID_LINE', 'Vật liệu đóng gói phải là phụ kiện, vật tư dùng thêm.', { field: 'usage_mode' })
      if (!Number.isFinite(threshold) || threshold < 0) {
        return fail('INVALID_LINE', 'Ngưỡng cảnh báo không hợp lệ.', { field: 'low_stock_threshold' })
      }
      if (sku) {
        const conflict =
          materials.some((m) => m.id !== id && normalizeSkuValue(m.sku) === sku) ||
          products.some((p) => normalizeSkuValue(p.sku) === sku)
        if (conflict) return fail('DUPLICATE_SKU', `Mã SKU "${sku}" đã tồn tại.`, { field: 'sku' })
      }

      if (id) {
        const existing = materials.find((m) => m.id === id)
        if (!existing) {
          return fail('WRONG_KIND', 'Không tìm thấy hàng hóa để cập nhật.')
        }
        const hasHistoryOrBalance = existing.quantity !== 0 || historyRows.some((h) => h.item_id === id)
        if (hasHistoryOrBalance && existing.unit !== unit) {
          return fail('INVALID_LINE', 'Không thể đổi đơn vị khi hàng hóa đã có tồn kho hoặc lịch sử.', { field: 'unit' })
        }
        setMaterials((curr) =>
          curr.map((m) =>
            m.id === id
              ? { ...m, sku, name, category, unit, usage_mode: usageMode, is_packaging: isPackaging, low_stock_threshold: threshold, notes, image_paths: imagePaths }
              : m,
          ),
        )
        return { ok: true, data: { id } }
      }

      const newId = createUUID()
      setMaterials((curr) => [
        ...curr,
        {
          id: newId,
          kind: 'material',
          sku,
          name,
          category,
          unit,
          quantity: 0,
          cost_per_unit: 0,
          usage_mode: usageMode,
          is_packaging: isPackaging,
          low_stock_threshold: threshold,
          is_active: true,
          notes,
          image_paths: imagePaths,
        },
      ])
      return { ok: true, data: { id: newId } }
    },
    [historyRows, materials, products, role],
  )

  const saveProduct = useCallback<CatalogActions['saveProduct']>(
    async (formData) => {
      if (role !== 'owner') return fail('FORBIDDEN', 'Chỉ chủ tiệm mới có quyền lưu thông tin sản phẩm.')
      const id = String(formData.get('id') ?? '').trim() || null
      const name = String(formData.get('name') ?? '').trim()
      const sku = normalizeSkuValue(String(formData.get('sku') ?? ''))
      const category = String(formData.get('category') ?? '').trim() || 'Thành phẩm'
      const unit = String(formData.get('unit') ?? '').trim()
      const price = parseStrictDecimal(String(formData.get('price_per_unit') ?? '0'))
      const sellableRaw = String(formData.get('is_sellable') ?? 'false')
      const isSellable = sellableRaw === 'true' || sellableRaw === 'on'
      const threshold = parseStrictDecimal(String(formData.get('low_stock_threshold') ?? '0'))
      const notes = String(formData.get('notes') ?? '').trim() || null
      let imagePaths: string[] = []
      try {
        const parsed = JSON.parse(String(formData.get('image_paths') ?? '[]'))
        imagePaths = Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
      } catch {
        return fail('IMAGE_INVALID', 'Danh sách ảnh không hợp lệ.')
      }

      if (!name) return fail('INVALID_LINE', 'Tên sản phẩm không được để trống.', { field: 'name' })
      if (!unit) return fail('INVALID_LINE', 'Đơn vị bán không được để trống.', { field: 'unit' })
      if (!Number.isFinite(price) || price < 0) {
        return fail('INVALID_LINE', 'Giá bán không được âm.', { field: 'price_per_unit' })
      }
      if (!Number.isFinite(threshold) || threshold < 0) {
        return fail('INVALID_LINE', 'Ngưỡng tồn thấp không hợp lệ.', { field: 'low_stock_threshold' })
      }
      if (sku) {
        const conflict =
          products.some((p) => p.id !== id && normalizeSkuValue(p.sku) === sku) ||
          materials.some((m) => normalizeSkuValue(m.sku) === sku)
        if (conflict) return fail('DUPLICATE_SKU', `Mã SKU "${sku}" đã tồn tại.`, { field: 'sku' })
      }

      if (id) {
        const existing = products.find((p) => p.id === id)
        if (!existing) return fail('WRONG_KIND', 'Không tìm thấy sản phẩm để cập nhật.')
        setProducts((curr) =>
          curr.map((p) =>
            p.id === id
              ? { ...p, sku, name, category, unit, price_per_unit: price, is_sellable: isSellable, low_stock_threshold: threshold, notes, image_paths: imagePaths }
              : p,
          ),
        )
        return { ok: true, data: { id } }
      }

      const newId = createUUID()
      setProducts((curr) => [
        ...curr,
        {
          id: newId,
          kind: 'product',
          sku,
          name,
          category,
          unit,
          quantity: 0,
          cost_per_unit: 0,
          price_per_unit: price,
          is_sellable: isSellable,
          low_stock_threshold: threshold,
          is_active: true,
          notes,
          image_paths: imagePaths,
        },
      ])
      return { ok: true, data: { id: newId } }
    },
    [materials, products, role],
  )

  const saveProductImages = useCallback<CatalogActions['saveProductImages']>(
    async (formData) => {
      const productId = String(formData.get('product_id') ?? '').trim()
      let imagePaths: string[] = []
      try {
        const parsed = JSON.parse(String(formData.get('image_paths') ?? '[]'))
        imagePaths = Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
      } catch {
        return fail('IMAGE_INVALID', 'Danh sách ảnh không hợp lệ.')
      }
      if (materials.some((m) => m.id === productId)) {
        setMaterials((curr) => curr.map((m) => (m.id === productId ? { ...m, image_paths: imagePaths } : m)))
        return { ok: true, data: null }
      }
      if (products.some((p) => p.id === productId)) {
        setProducts((curr) => curr.map((p) => (p.id === productId ? { ...p, image_paths: imagePaths } : p)))
        return { ok: true, data: null }
      }
      return fail('INVALID_LINE', 'Không tìm thấy mặt hàng cần cập nhật ảnh.')
    },
    [materials, products],
  )

  const setInventoryItemActive = useCallback<CatalogActions['setInventoryItemActive']>(
    async (formData) => {
      if (role !== 'owner') return fail('FORBIDDEN', 'Chỉ chủ tiệm mới có quyền ẩn hoặc khôi phục mặt hàng.')
      const itemId = String(formData.get('product_id') ?? '').trim()
      const nextActive = String(formData.get('is_active') ?? '') === 'true'
      const mat = materials.find((m) => m.id === itemId)
      const prod = products.find((p) => p.id === itemId)
      const target = mat ?? prod
      if (!target) return fail('INVALID_LINE', 'Không tìm thấy mặt hàng.')
      if (!nextActive && target.quantity !== 0) {
        return fail('INSUFFICIENT_STOCK', 'Tồn kho phải bằng 0 trước khi ẩn mặt hàng.')
      }
      if (mat) {
        setMaterials((curr) => curr.map((m) => (m.id === itemId ? { ...m, is_active: nextActive } : m)))
      } else {
        setProducts((curr) => curr.map((p) => (p.id === itemId ? { ...p, is_active: nextActive } : p)))
      }
      return { ok: true, data: null }
    },
    [materials, products, role],
  )

  const saveProductRecipe = useCallback<CatalogActions['saveProductRecipe']>(
    async (formData) => {
      if (role !== 'owner') return fail('FORBIDDEN', 'Chỉ chủ tiệm mới được lưu công thức.')
      const outputId = String(formData.get('output_product_id') ?? '').trim()
      const outputQty = parseStrictDecimal(String(formData.get('output_quantity') ?? '0'))
      let rawLines: Array<{ material_id: string; quantity_per_output: number }> = []
      try {
        rawLines = JSON.parse(String(formData.get('lines') ?? '[]'))
      } catch {
        return fail('INVALID_LINE', 'Danh sách nguyên liệu công thức không hợp lệ.')
      }
      const outProd = products.find((p) => p.id === outputId && p.is_active)
      if (!outProd) return fail('WRONG_KIND', 'Sản phẩm đầu ra không hợp lệ hoặc đã ngừng hoạt động.')
      if (!Number.isFinite(outputQty) || outputQty <= 0 || !rawLines.length) {
        return fail('INVALID_LINE', 'Công thức cần số lượng đầu ra > 0 và ít nhất 1 nguyên liệu.')
      }

      const normalizedInputs: Array<{
        material_id: UUID
        name: string
        unit: string
        quantity_per_output: number
      }> = []
      for (const l of rawLines) {
        const mat = materials.find((m) => m.id === l.material_id && m.is_active)
        if (!mat || mat.usage_mode !== 'recipe') {
          return fail('WRONG_KIND', 'Công thức chỉ chấp nhận Hàng hóa ở chế độ định mức.')
        }
        if (!Number.isFinite(l.quantity_per_output) || l.quantity_per_output <= 0) {
          return fail('INVALID_LINE', 'Lượng nguyên liệu phải lớn hơn 0.')
        }
        normalizedInputs.push({
          material_id: mat.id,
          name: mat.name,
          unit: mat.unit,
          quantity_per_output: roundScale(l.quantity_per_output / outputQty, 3),
        })
      }

      const updatedSummary = {
        output_product_id: outProd.id,
        output_product_name: outProd.name,
        output_unit: outProd.unit,
        output_quantity: outputQty,
        inputs: normalizedInputs,
        updated_at: new Date().toISOString(),
      }

      setRecipes((curr) => {
        const others = curr.recipes.filter((r) => r.output_product_id !== outProd.id)
        const nextList = [updatedSummary, ...others]
        return { recipes: nextList, recipeCount: nextList.length }
      })
      setProductionDefaults((curr) => ({
        ...curr,
        [outProd.id]: {
          source: 'recipe',
          inputs: normalizedInputs.map((i) => ({ material_id: i.material_id, quantity_used: i.quantity_per_output })),
          flexible_uses: curr[outProd.id]?.flexible_uses ?? [],
          incomplete: false,
        },
      }))
      return { ok: true, data: { id: outProd.id } }
    },
    [materials, products, role],
  )

  const addProduct = useCallback<CatalogActions['addProduct']>(
    async (formData) => {
      const key = String(formData.get('idempotency_key') ?? '').trim()
      if (committedActionKeys[key]) return { ok: true, data: { id: committedActionKeys[key] } }

      const isCreating = formData.get('production_mode') === 'create'
      const outputId = String(formData.get('output_product_id') ?? '').trim()
      const outputQty = parseStrictDecimal(String(formData.get('output_quantity') ?? '0'))
      const note = String(formData.get('note') ?? '').trim() || null
      const inputs = JSON.parse(String(formData.get('inputs') ?? '[]')) as Array<{ material_id: string; quantity_used: number }>
      const accessoryCost = parseStrictDecimal(String(formData.get('accessory_cost') ?? '0'))

      const newName = String(formData.get('new_product_name') ?? '').trim()
      const newUnit = String(formData.get('new_product_unit') ?? '').trim()
      const newPrice = parseStrictDecimal(String(formData.get('new_product_price') ?? '0'))
      if (isCreating && (!newName || !newUnit || !Number.isFinite(newPrice) || newPrice < 0)) {
        return fail('INVALID_LINE', 'Thông tin sản phẩm mới chưa hợp lệ.')
      }
      const newProduct: ProductRow = {
        id: createUUID(), kind: 'product', name: newName, unit: newUnit, sku: null,
        category: 'Thành phẩm', quantity: 0, cost_per_unit: 0, price_per_unit: newPrice,
        is_sellable: true, low_stock_threshold: 0, is_active: true, notes: null,
        image_paths: JSON.parse(String(formData.get('image_paths') ?? '[]')),
      }
      const outProd = isCreating ? newProduct : products.find((p) => p.id === outputId && p.is_active)
      if (!outProd) return fail('WRONG_KIND', 'Sản phẩm đầu ra không tồn tại hoặc đã ngừng theo dõi.')
      if (!Number.isFinite(outputQty) || outputQty <= 0) return fail('INVALID_LINE', 'Số lượng sản phẩm phải > 0.')
      if (!Number.isFinite(accessoryCost) || accessoryCost < 0) return fail('INVALID_LINE', 'Giá phụ kiện chưa hợp lệ.')

      const nextMaterials = materials.map((m) => ({ ...m }))
      let totalCost = accessoryCost

      for (const row of inputs) {
        const mat = nextMaterials.find((m) => m.id === row.material_id && m.is_active)
        if (!mat || mat.usage_mode !== 'recipe') {
          return fail('WRONG_KIND', 'Nguyên liệu làm hàng phải là Hàng hóa theo định mức đang hoạt động.')
        }
        if (mat.quantity < row.quantity_used) {
          return fail('INSUFFICIENT_STOCK', `Không đủ tồn kho "${mat.name}" (còn ${mat.quantity} ${mat.unit}).`)
        }
        mat.quantity = roundScale(mat.quantity - row.quantity_used, 3)
        totalCost = roundScale(totalCost + row.quantity_used * mat.cost_per_unit, 2)
      }
      totalCost = roundScale(totalCost, 2)
      if (isCreating && newPrice <= totalCost / outputQty) {
        return fail('PRICE_BELOW_COST', 'Giá bán mỗi đơn vị phải cao hơn giá vốn ước tính mỗi sản phẩm.')
      }

      const runId = createUUID()
      const nowIso = new Date().toISOString()
      const nextProducts = (isCreating ? [...products, newProduct] : products).map((p) => {
        if (p.id !== outProd.id) return p
        const newQty = roundScale(p.quantity + outputQty, 3)
        const newAvg = newQty > 0 ? roundScale((p.quantity * p.cost_per_unit + totalCost) / newQty, 4) : 0
        return { ...p, quantity: newQty, cost_per_unit: newAvg }
      })

      setMaterials(nextMaterials)
      setProducts(nextProducts)
      setProductionDefaults((curr) => ({
        ...curr,
        [outProd.id]: {
          source: 'latest',
          inputs: inputs.map((i) => ({ material_id: i.material_id, quantity_used: roundScale(i.quantity_used / outputQty, 3) })),
          flexible_uses: [],
          incomplete: false,
        },
      }))
      setHistoryRows((curr) => [
        {
          id: createUUID(),
          item_id: outProd.id,
          kind: 'product',
          item_name_snapshot: outProd.name,
          item_unit_snapshot: outProd.unit,
          movement_type: 'production_output',
          source_type: 'production_run',
          source_id: runId,
          source_reference: `SX-${shortReferenceId(runId)}`,
          quantity_delta: outputQty,
          quantity_after: nextProducts.find((p) => p.id === outProd.id)?.quantity ?? null,
          cost_per_unit_snapshot: roundScale(totalCost / outputQty, 4),
          reason: note,
          actor_id: actorId,
          actor_name: actorName,
          created_at: nowIso,
        },
        ...curr,
      ])
      setCommittedActionKeys((curr) => ({ ...curr, [key]: runId }))
      return { ok: true, data: { id: runId } }
    },
    [actorId, actorName, committedActionKeys, materials, products],
  )

  const completeSale = useCallback<CatalogActions['completeSale']>(
    async (formData) => {
      const key = String(formData.get('idempotency_key') ?? '').trim()
      if (committedActionKeys[key]) return { ok: true, data: { id: committedActionKeys[key] } }

      const discount = parseStrictDecimal(String(formData.get('discount_amount') ?? '0'))
      const note = String(formData.get('note') ?? '').trim() || null
      const lines = JSON.parse(String(formData.get('lines') ?? '[]')) as Array<{
        product_id: string
        quantity: number
        unit_price: number
      }>
      const flexibleUses = JSON.parse(String(formData.get('flexible_uses') ?? '[]')) as Array<{
        material_id: string
        quantity_used: number
        reason: string
      }>

      if (!lines.length || !Number.isFinite(discount) || discount < 0) {
        return fail('INVALID_LINE', 'Đơn bán cần ít nhất 1 sản phẩm và giảm giá hợp lệ.')
      }

      const nextProducts = products.map((p) => ({ ...p }))
      const nextMaterials = materials.map((m) => ({ ...m }))

      let subtotal = 0
      let productCost = 0
      for (const l of lines) {
        if (nextMaterials.some((m) => m.id === l.product_id)) {
          return fail('WRONG_KIND', 'Hàng hóa nguyên liệu không thể xuất bán trên dòng doanh thu.')
        }
        const prod = nextProducts.find((p) => p.id === l.product_id && p.is_active)
        if (!prod) return fail('INACTIVE', 'Sản phẩm không tồn tại hoặc đã ngừng theo dõi.')
        if (!prod.is_sellable) return fail('WRONG_KIND', `Sản phẩm "${prod.name}" chưa mở bán.`)
        if (prod.quantity < l.quantity) {
          return fail('INSUFFICIENT_STOCK', `Không đủ tồn kho "${prod.name}" (còn ${prod.quantity} ${prod.unit}).`)
        }
        prod.quantity = roundScale(prod.quantity - l.quantity, 3)
        subtotal = roundScale(subtotal + l.quantity * l.unit_price, 2)
        productCost = roundScale(productCost + l.quantity * prod.cost_per_unit, 2)
      }
      if (discount > subtotal) return fail('INVALID_LINE', 'Giảm giá không được vượt quá tạm tính đơn hàng.')

      let supplyCost = 0
      for (const f of flexibleUses) {
        const mat = nextMaterials.find((m) => m.id === f.material_id && m.is_active && m.usage_mode === 'flexible')
        if (!mat) return fail('WRONG_KIND', 'Vật tư gói phải là Hàng hóa linh hoạt đang hoạt động.')
        if (!f.reason?.trim()) return fail('INVALID_LINE', 'Cần nhập lý do cho vật tư gói kèm.')
        if (mat.quantity < f.quantity_used) {
          return fail('INSUFFICIENT_STOCK', `Không đủ tồn kho "${mat.name}" (còn ${mat.quantity} ${mat.unit}).`)
        }
        mat.quantity = roundScale(mat.quantity - f.quantity_used, 3)
        supplyCost = roundScale(supplyCost + f.quantity_used * mat.cost_per_unit, 2)
      }

      const saleId = createUUID()
      const soldAt = new Date().toISOString()
      const totalAmount = roundScale(subtotal - discount, 2)
      const totalCost = roundScale(productCost + supplyCost, 2)

      const saleRow: SaleRow = {
        id: saleId,
        sold_at: soldAt,
        created_by: actorId,
        creatorName: actorName,
        note,
        total_amount: totalAmount,
        total_cost: totalCost,
        gross_profit: roundScale(totalAmount - totalCost, 2),
        lines: lines.map((l) => {
          const prod = products.find((p) => p.id === l.product_id)!
          const lineSub = roundScale(l.quantity * l.unit_price, 2)
          const allocDisc = subtotal > 0 ? roundScale((discount * lineSub) / subtotal, 2) : 0
          return {
            line_id: createUUID(),
            product_id: prod.id,
            product_name_snapshot: prod.name,
            product_unit_snapshot: prod.unit,
            quantity: l.quantity,
            unit_price: l.unit_price,
            subtotal: lineSub,
            allocated_discount: allocDisc,
            revenue: roundScale(lineSub - allocDisc, 2),
            unit_cost_snapshot: prod.cost_per_unit,
          }
        }),
      }

      setProducts(nextProducts)
      setMaterials(nextMaterials)
      setSaleRows((curr) => [saleRow, ...curr])
      setCommittedActionKeys((curr) => ({ ...curr, [key]: saleId }))
      return { ok: true, data: { id: saleId } }
    },
    [actorId, actorName, committedActionKeys, materials, products],
  )

  const makeAndSellProduct = useCallback<CatalogActions['makeAndSellProduct']>(
    async (formData) => {
      const key = String(formData.get('idempotency_key') ?? '').trim()
      if (committedActionKeys[key]) return { ok: true, data: { id: committedActionKeys[key] } }

      const outputId = String(formData.get('output_product_id') ?? '').trim()
      const qty = parseStrictDecimal(String(formData.get('quantity') ?? '0'))
      const unitPrice = parseStrictDecimal(String(formData.get('unit_price') ?? '0'))
      const discount = parseStrictDecimal(String(formData.get('discount_amount') ?? '0'))
      const note = String(formData.get('note') ?? '').trim() || null
      const prodInputs = JSON.parse(String(formData.get('production_inputs') ?? '[]')) as Array<{
        material_id: string
        quantity_used: number
      }>
      const prodFlex = JSON.parse(String(formData.get('production_flexible_uses') ?? '[]')) as Array<{
        material_id: string
        quantity_used: number
        reason: string
      }>
      const saleFlex = JSON.parse(String(formData.get('sale_flexible_uses') ?? '[]')) as Array<{
        material_id: string
        quantity_used: number
        reason: string
      }>

      const outProd = products.find((p) => p.id === outputId && p.is_active)
      if (!outProd || !outProd.is_sellable) {
        return fail('WRONG_KIND', 'Sản phẩm làm theo đơn phải đang hoạt động và mở bán.')
      }

      const nextMaterials = materials.map((m) => ({ ...m }))
      let prodCost = 0
      for (const inp of prodInputs) {
        const mat = nextMaterials.find((m) => m.id === inp.material_id && m.is_active && m.usage_mode === 'recipe')
        if (!mat) return fail('WRONG_KIND', 'Nguyên liệu phải là Hàng hóa định mức đang hoạt động.')
        if (mat.quantity < inp.quantity_used) {
          return fail('INSUFFICIENT_STOCK', `Không đủ tồn kho "${mat.name}" (còn ${mat.quantity} ${mat.unit}).`)
        }
        mat.quantity = roundScale(mat.quantity - inp.quantity_used, 3)
        prodCost = roundScale(prodCost + inp.quantity_used * mat.cost_per_unit, 2)
      }
      for (const f of prodFlex) {
        const mat = nextMaterials.find((m) => m.id === f.material_id && m.is_active && m.usage_mode === 'flexible')
        if (!mat) return fail('WRONG_KIND', 'Vật tư khi làm phải là Hàng hóa linh hoạt.')
        if (mat.quantity < f.quantity_used) {
          return fail('INSUFFICIENT_STOCK', `Không đủ tồn kho "${mat.name}" (còn ${mat.quantity} ${mat.unit}).`)
        }
        mat.quantity = roundScale(mat.quantity - f.quantity_used, 3)
        prodCost = roundScale(prodCost + f.quantity_used * mat.cost_per_unit, 2)
      }

      let saleFlexCost = 0
      for (const f of saleFlex) {
        const mat = nextMaterials.find((m) => m.id === f.material_id && m.is_active && m.usage_mode === 'flexible')
        if (!mat) return fail('WRONG_KIND', 'Vật tư gói phải là Hàng hóa linh hoạt.')
        if (mat.quantity < f.quantity_used) {
          return fail('INSUFFICIENT_STOCK', `Không đủ tồn kho "${mat.name}" (còn ${mat.quantity} ${mat.unit}).`)
        }
        mat.quantity = roundScale(mat.quantity - f.quantity_used, 3)
        saleFlexCost = roundScale(saleFlexCost + f.quantity_used * mat.cost_per_unit, 2)
      }

      const saleId = createUUID()
      const soldAt = new Date().toISOString()
      const subtotal = roundScale(qty * unitPrice, 2)
      const totalAmount = roundScale(subtotal - discount, 2)
      const totalCost = roundScale(prodCost + saleFlexCost, 2)

      const saleRow: SaleRow = {
        id: saleId,
        sold_at: soldAt,
        created_by: actorId,
        creatorName: actorName,
        note,
        total_amount: totalAmount,
        total_cost: totalCost,
        gross_profit: roundScale(totalAmount - totalCost, 2),
        lines: [
          {
            line_id: createUUID(),
            product_id: outProd.id,
            product_name_snapshot: outProd.name,
            product_unit_snapshot: outProd.unit,
            quantity: qty,
            unit_price: unitPrice,
            subtotal,
            allocated_discount: discount,
            revenue: totalAmount,
            unit_cost_snapshot: roundScale(prodCost / qty, 4),
          },
        ],
      }

      setMaterials(nextMaterials)
      setSaleRows((curr) => [saleRow, ...curr])
      setCommittedActionKeys((curr) => ({ ...curr, [key]: saleId }))
      return { ok: true, data: { id: saleId } }
    },
    [actorId, actorName, committedActionKeys, materials, products],
  )

  const recordFlexibleUse = useCallback<CatalogActions['recordFlexibleUse']>(
    async (formData) => {
      const key = String(formData.get('idempotency_key') ?? '').trim()
      if (committedActionKeys[key]) return { ok: true, data: { id: committedActionKeys[key] } }

      const matId = String(formData.get('product_id') ?? '').trim()
      const qty = parseStrictDecimal(String(formData.get('quantity') ?? '0'))
      const reason = String(formData.get('reason') ?? '').trim()
      const mat = materials.find((m) => m.id === matId && m.is_active)
      if (!mat || mat.usage_mode !== 'flexible') {
        return fail('WRONG_KIND', 'Chỉ được ghi dùng trực tiếp cho Hàng hóa ở chế độ linh hoạt.')
      }
      if (!Number.isFinite(qty) || qty <= 0 || !reason) {
        return fail('INVALID_LINE', 'Số lượng phải > 0 và cần lý do rõ ràng.')
      }
      if (mat.quantity < qty) {
        return fail('INSUFFICIENT_STOCK', `Không đủ tồn kho "${mat.name}" (còn ${mat.quantity} ${mat.unit}).`)
      }
      const nextQty = roundScale(mat.quantity - qty, 3)
      const useId = createUUID()
      setMaterials((curr) => curr.map((m) => (m.id === mat.id ? { ...m, quantity: nextQty } : m)))
      setHistoryRows((curr) => [
        {
          id: createUUID(),
          item_id: mat.id,
          kind: 'material',
          item_name_snapshot: mat.name,
          item_unit_snapshot: mat.unit,
          movement_type: 'flexible_use',
          source_type: 'manual_use',
          source_id: useId,
          source_reference: 'Ghi dùng',
          quantity_delta: -qty,
          quantity_after: nextQty,
          cost_per_unit_snapshot: mat.cost_per_unit,
          reason,
          actor_id: actorId,
          actor_name: actorName,
          created_at: new Date().toISOString(),
        },
        ...curr,
      ])
      setCommittedActionKeys((curr) => ({ ...curr, [key]: useId }))
      return { ok: true, data: { id: useId } }
    },
    [actorId, actorName, committedActionKeys, materials],
  )

  const setFlexibleMaterialQuantity = useCallback<CatalogActions['setFlexibleMaterialQuantity']>(
    async (formData) => {
      const materialId = String(formData.get('material_id') ?? '')
      const newQuantity = parseStrictDecimal(String(formData.get('new_quantity') ?? ''))
      const material = materials.find((item) => item.id === materialId && item.is_active)
      if (!material || material.usage_mode !== 'flexible') return fail('WRONG_KIND', 'Chỉ cập nhật tồn cho phụ kiện, vật tư dùng thêm.')
      if (!Number.isFinite(newQuantity) || newQuantity < 0 || newQuantity >= material.quantity) {
        return fail('INVALID_LINE', 'Số lượng mới phải thấp hơn tồn hiện tại.')
      }
      const useForm = new FormData()
      useForm.set('idempotency_key', String(formData.get('idempotency_key') ?? ''))
      useForm.set('product_id', materialId)
      useForm.set('quantity', String(roundScale(material.quantity - newQuantity, 3)))
      useForm.set('reason', `Cập nhật tồn từ ${material.quantity} xuống ${newQuantity}`)
      return recordFlexibleUse(useForm)
    },
    [materials, recordFlexibleUse],
  )

  const recordStockAdjustment = useCallback<CatalogActions['recordStockAdjustment']>(
    async (formData) => {
      if (role !== 'owner') return fail('FORBIDDEN', 'Chỉ chủ tiệm được phép điều chỉnh tồn kho.')
      const key = String(formData.get('idempotency_key') ?? '').trim()
      if (committedActionKeys[key]) return { ok: true, data: { id: committedActionKeys[key] } }

      const itemId = String(formData.get('product_id') ?? '').trim()
      const delta = parseStrictDecimal(String(formData.get('quantity_delta') ?? '0'))
      const incomingRaw = String(formData.get('incoming_unit_cost') ?? '').trim()
      const incomingCost = incomingRaw ? parseStrictDecimal(incomingRaw) : null
      const reason = String(formData.get('reason') ?? '').trim()

      const mat = materials.find((m) => m.id === itemId && m.is_active)
      const prod = products.find((p) => p.id === itemId && p.is_active)
      const target = mat ?? prod
      if (!target) return fail('INVALID_LINE', 'Không tìm thấy mặt hàng đang hoạt động.')
      if (!Number.isFinite(delta) || delta === 0 || !reason) {
        return fail('INVALID_LINE', 'Thay đổi phải khác 0 và cần lý do kiểm kho.')
      }
      if (target.quantity + delta < 0) {
        return fail('INSUFFICIENT_STOCK', 'Tồn kho sau điều chỉnh không được âm.')
      }
      const nextQty = roundScale(target.quantity + delta, 3)
      let nextCost = target.cost_per_unit
      if (delta > 0 && incomingCost !== null && Number.isFinite(incomingCost) && incomingCost >= 0 && nextQty > 0) {
        nextCost = roundScale((target.quantity * target.cost_per_unit + delta * incomingCost) / nextQty, 4)
      }

      if (mat) {
        setMaterials((curr) => curr.map((m) => (m.id === mat.id ? { ...m, quantity: nextQty, cost_per_unit: nextCost } : m)))
      } else {
        setProducts((curr) => curr.map((p) => (p.id === prod!.id ? { ...p, quantity: nextQty, cost_per_unit: nextCost } : p)))
      }
      const adjId = createUUID()
      setHistoryRows((curr) => [
        {
          id: createUUID(),
          item_id: target.id,
          kind: target.kind,
          item_name_snapshot: target.name,
          item_unit_snapshot: target.unit,
          movement_type: 'correction',
          source_type: 'adjustment',
          source_id: adjId,
          source_reference: 'Kiểm kho',
          quantity_delta: delta,
          quantity_after: nextQty,
          cost_per_unit_snapshot: incomingCost ?? target.cost_per_unit,
          reason,
          actor_id: actorId,
          actor_name: actorName,
          created_at: new Date().toISOString(),
        },
        ...curr,
      ])
      setCommittedActionKeys((curr) => ({ ...curr, [key]: adjId }))
      return { ok: true, data: { id: adjId } }
    },
    [actorId, actorName, committedActionKeys, materials, products, role],
  )

  const loadReceipts = useCallback(
    async (options: ReceiptOptions): Promise<ReceiptsResult> => {
      const fromMs = Date.parse(`${options.from}T00:00:00+07:00`)
      const toMs = Date.parse(`${options.to}T23:59:59.999+07:00`)
      const periodFiltered = receiptRows.filter((r) => {
        const ms = Date.parse(r.received_at)
        if (Number.isFinite(fromMs) && ms < fromMs) return false
        if (Number.isFinite(toMs) && ms > toMs) return false
        if (options.material_id && !r.lines.some((l) => l.material_id === options.material_id)) return false
        return true
      })
      const totals = computeReceiptTotals(periodFiltered)
      const tabFiltered = periodFiltered.filter((r) => {
        if (options.hasWaste && !r.lines.some((l) => (l.waste_quantity_base ?? 0) > 0)) return false
        if (options.hasPhotos && r.imageUrls.length === 0) return false
        return true
      })
      return { rows: tabFiltered, nextCursor: null, totals }
    },
    [receiptRows],
  )

  const loadHistory = useCallback(
    async (options: HistoryOptions): Promise<HistoryResult> => {
      const filtered = options.item_id
        ? historyRows.filter((row) => row.item_id === options.item_id)
        : historyRows
      return { rows: filtered, nextCursor: null }
    },
    [historyRows],
  )

  const loadMaterialHistory = useCallback(
    async (materialId: UUID) => historyRows.filter((row) => row.item_id === materialId),
    [historyRows],
  )

  const loadSales = useCallback(
    async (): Promise<SalesResult> => ({ rows: saleRows, nextCursor: null }),
    [saleRows],
  )

  const onDiscardMediaImage = useCallback(async () => true, [])

  const onUploadMediaFiles = useCallback<MediaFilesUploader>(
    async (entity: MediaImageEntity, files: File[]) => {
      const results = await Promise.all(
        files.map(
          (file) =>
            new Promise<{ path: string; url: string }>((resolve, reject) => {
              const ext =
                MEDIA_IMAGE_EXTENSIONS[file.type as keyof typeof MEDIA_IMAGE_EXTENSIONS] ?? 'png'
              const path = `${entity}/${createUUID()}.${ext}`
              const reader = new FileReader()
              reader.onload = () => {
                const url = typeof reader.result === 'string' ? reader.result : ''
                setImageUrlsByPath((curr) => ({ ...curr, [path]: url }))
                resolve({ path, url })
              }
              reader.onerror = () => reject(new Error('File read error'))
              reader.readAsDataURL(file)
            }),
        ),
      )
      return results
    },
    [],
  )

  const stockSummary = useMemo<StockSummary>(() => {
    const low = [...materials, ...products]
      .filter((i) => i.is_active && i.quantity <= i.low_stock_threshold)
      .map(({ id, kind, name, unit, quantity, low_stock_threshold }) => ({
        id,
        kind,
        name,
        unit,
        quantity,
        low_stock_threshold,
      }))
    return { lowStockCount: low.length, lowItems: low }
  }, [materials, products])

  const receipts = useMemo<ReceiptsResult>(
    () => ({
      rows: receiptRows,
      nextCursor: null,
      totals: computeReceiptTotals(receiptRows),
    }),
    [receiptRows],
  )

  const actions = useMemo<CatalogActions>(
    () => ({
      receiveGoods,
      saveMaterial,
      saveProduct,
      saveProductRecipe,
      addProduct,
      completeSale,
      makeAndSellProduct,
      saveProductImages,
      setInventoryItemActive,
      recordStockAdjustment,
      recordFlexibleUse,
      setFlexibleMaterialQuantity,
    }),
    [
      addProduct,
      completeSale,
      makeAndSellProduct,
      receiveGoods,
      recordFlexibleUse,
      setFlexibleMaterialQuantity,
      recordStockAdjustment,
      saveMaterial,
      saveProduct,
      saveProductImages,
      saveProductRecipe,
      setInventoryItemActive,
    ],
  )

  const value = useMemo<PreviewContextValue>(
    () => ({
      caseName,
      availableCases: catalogCaseNames,
      selectCase,
      resetCase,
      role,
      setRole,
      isLoadingPreview,
      setIsLoadingPreview,
      simulateTemporaryError,
      setSimulateTemporaryError,
      materials,
      products,
      imageUrlsByPath,
      receiptState,
      requestedItemId,
      receipts,
      history: { rows: historyRows, nextCursor: null },
      productionDefaults,
      recipes,
      sales: { rows: saleRows, nextCursor: null },
      stockSummary,
      actions,
      loadReceipts,
      loadHistory,
      loadMaterialHistory,
      loadSales,
      onDiscardMediaImage,
      onUploadMediaFiles,
    }),
    [
      actions,
      caseName,
      historyRows,
      imageUrlsByPath,
      isLoadingPreview,
      loadHistory,
      loadMaterialHistory,
      loadReceipts,
      loadSales,
      materials,
      onDiscardMediaImage,
      onUploadMediaFiles,
      productionDefaults,
      products,
      receiptState,
      receipts,
      recipes,
      requestedItemId,
      resetCase,
      role,
      saleRows,
      selectCase,
      setRole,
      simulateTemporaryError,
      stockSummary,
    ],
  )

  return <QueryClientProvider client={queryClient}><PreviewContext.Provider value={value}>{children}</PreviewContext.Provider></QueryClientProvider>
}

export function usePreviewStore() {
  const ctx = useContext(PreviewContext)
  if (!ctx) throw new Error('usePreviewStore must be used inside PreviewStoreProvider')
  return ctx
}
