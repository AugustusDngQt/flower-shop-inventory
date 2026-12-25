import { createUUID } from '@/lib/client/uuid'
import type { MaterialRow, ProductionDefaults, UUID } from '@/lib/domain/catalog-contract'
import { parseStrictDecimal, roundScale } from '@/lib/client/catalog-errors'

export type ScaledProductionInputDraft = {
  line_id: string
  material_id: UUID | ''
  quantity_per_output: number
  quantity_used: string
}

export type ScaledProductionFlexibleDraft = {
  line_id: string
  material_id: UUID | ''
  quantity_per_output: number
  quantity_used: string
  reason: string
}

export type InitializedProductionDraft = {
  source: 'latest' | 'recipe' | 'empty'
  incomplete: boolean
  inputs: ScaledProductionInputDraft[]
  flexible: ScaledProductionFlexibleDraft[]
}

export function formatScaledQty(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return ''
  return String(roundScale(value, 3))
}

/**
 * Resolve per-product defaults into a draft scaled once by `batchQuantity`.
 * Inactive inputs/flexible supplies are excluded and reflected in `incomplete`.
 */
export function buildProductionDraftFromDefaults(
  outputProductId: string,
  batchQuantityRaw: string,
  defaults: ProductionDefaults,
  recipeMaterials: MaterialRow[],
  flexibleMaterials: MaterialRow[],
): InitializedProductionDraft {
  const entry = outputProductId ? defaults[outputProductId] : undefined
  const activeRecipeIds = new Set(recipeMaterials.filter((m) => m.is_active && m.usage_mode === 'recipe').map((m) => m.id))
  const activeFlexibleIds = new Set(flexibleMaterials.filter((m) => m.is_active && m.usage_mode === 'flexible').map((m) => m.id))

  const batchQty = parseStrictDecimal(batchQuantityRaw)
  const multiplier = Number.isFinite(batchQty) && batchQty > 0 ? batchQty : 1

  if (!entry) {
    return {
      source: 'empty',
      incomplete: false,
      inputs: [{ line_id: createUUID(), material_id: '', quantity_per_output: 0, quantity_used: '' }],
      flexible: [],
    }
  }

  let droppedInactive = false
  const inputs: ScaledProductionInputDraft[] = []
  for (const row of entry.inputs) {
    if (!activeRecipeIds.has(row.material_id)) {
      droppedInactive = true
      continue
    }
    inputs.push({
      line_id: createUUID(),
      material_id: row.material_id,
      quantity_per_output: row.quantity_used,
      quantity_used: formatScaledQty(row.quantity_used * multiplier),
    })
  }

  const flexible: ScaledProductionFlexibleDraft[] = []
  for (const row of entry.flexible_uses) {
    if (!activeFlexibleIds.has(row.material_id)) {
      droppedInactive = true
      continue
    }
    flexible.push({
      line_id: createUUID(),
      material_id: row.material_id,
      quantity_per_output: row.quantity_used,
      // Always ask for a fresh flexible-use reason on each run.
      quantity_used: formatScaledQty(row.quantity_used * multiplier),
      reason: '',
    })
  }

  return {
    source: entry.source,
    incomplete: entry.incomplete || droppedInactive,
    inputs: inputs.length
      ? inputs
      : [{ line_id: createUUID(), material_id: '', quantity_per_output: 0, quantity_used: '' }],
    flexible,
  }
}

export function rescaleDraftRows<T extends { quantity_per_output: number; quantity_used: string }>(
  rows: T[],
  nextBatchQuantityRaw: string,
): T[] {
  const nextQty = parseStrictDecimal(nextBatchQuantityRaw)
  if (!Number.isFinite(nextQty) || nextQty <= 0) {
    return rows.map((row) => ({ ...row, quantity_used: '' }))
  }
  return rows.map((row) => ({
    ...row,
    quantity_used: row.quantity_per_output > 0 ? formatScaledQty(row.quantity_per_output * nextQty) : row.quantity_used,
  }))
}

export function deriveRateFromBatchTotal(totalRaw: string, batchQuantityRaw: string): number {
  const total = parseStrictDecimal(totalRaw)
  const batch = parseStrictDecimal(batchQuantityRaw)
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(batch) || batch <= 0) return 0
  return total / batch
}
