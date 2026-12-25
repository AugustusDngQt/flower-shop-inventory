// Shared choices for material stock and purchase units.
export const MATERIAL_UNITS = [
  'cành', 'bông', 'bó', 'lá', 'nhánh', 'chậu', 'cây',
  'tờ', 'cuộn', 'mét', 'miếng', 'cái', 'hộp', 'gói',
  'túi', 'thùng', 'chai', 'lọ', 'kg', 'g', 'lít', 'ml',
] as const

export const CREATE_CATEGORY_OPTION = '__create_material_category__'

export type MaterialUnit = (typeof MATERIAL_UNITS)[number]

// A link means the right-hand unit can be counted inside one left-hand unit.
// These are allowed directions only; the actual quantity is entered per receipt.
const SMALLER_UNITS: Partial<Record<MaterialUnit, readonly MaterialUnit[]>> = {
  thùng: ['hộp', 'gói', 'túi', 'chai', 'lọ', 'bó', 'cuộn', 'chậu'],
  hộp: ['cái', 'miếng', 'tờ', 'bông', 'kg', 'g'],
  gói: ['cái', 'miếng', 'tờ', 'kg', 'g'],
  túi: ['cái', 'miếng', 'tờ', 'kg', 'g'],
  bó: ['cành', 'nhánh', 'lá', 'bông'],
  cành: ['nhánh', 'lá', 'bông'],
  nhánh: ['lá', 'bông'],
  chậu: ['cây'],
  cây: ['cành', 'nhánh', 'lá', 'bông'],
  cuộn: ['mét', 'tờ'],
  chai: ['lít', 'ml'],
  lọ: ['lít', 'ml'],
  lít: ['ml'],
  kg: ['g'],
}

export function canStoreInUnit(purchaseUnit: string, stockUnit: string): boolean {
  if (!purchaseUnit || !stockUnit) return false
  if (purchaseUnit === stockUnit) return true
  const visited = new Set<string>()
  const queue = [...(SMALLER_UNITS[purchaseUnit as MaterialUnit] ?? [])]
  while (queue.length) {
    const unit = queue.shift()!
    if (unit === stockUnit) return true
    if (visited.has(unit)) continue
    visited.add(unit)
    queue.push(...(SMALLER_UNITS[unit] ?? []))
  }
  return false
}

export function stockUnitsForPurchase(purchaseUnit: string): string[] {
  return materialUnitOptions(purchaseUnit).filter((unit) => canStoreInUnit(purchaseUnit, unit))
}

export function purchaseUnitsForStock(stockUnit: string): string[] {
  return materialUnitOptions(stockUnit).filter((unit) => canStoreInUnit(unit, stockUnit))
}

export function materialUnitOptions(current?: string) {
  const value = current?.trim()
  return value && !MATERIAL_UNITS.some((unit) => unit === value)
    ? [value, ...MATERIAL_UNITS]
    : [...MATERIAL_UNITS]
}

export function materialCategoryOptions(categories: string[], current?: string) {
  return [...new Set([...categories, current ?? '', 'Khác'].map((category) => category.trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'vi'))
}
