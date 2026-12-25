import type { ActionFailure, CatalogErrorCode, MaterialRow, ProductRow } from '@/lib/domain/catalog-contract'

const ERROR_SUMMARIES: Record<CatalogErrorCode, string> = {
  INVALID_LINE: 'Dữ liệu nhập chưa hợp lệ. Kiểm tra lại số lượng, đơn giá hoặc hệ số quy đổi.',
  PRICE_BELOW_COST: 'Giá bán mỗi đơn vị phải cao hơn giá vốn ước tính mỗi sản phẩm.',
  WRONG_KIND: 'Sai loại mặt hàng: hàng hóa nguyên liệu không thể bán và sản phẩm không thể nhập kho.',
  INACTIVE: 'Mặt hàng đã ngừng theo dõi. Hãy chọn mặt hàng đang hoạt động hoặc khôi phục trong Kho.',
  DUPLICATE_LINE: 'Có dòng bị trùng mã dòng trong cùng phiếu.',
  DUPLICATE_SKU: 'Mã SKU đã tồn tại trên hệ thống. Hãy đổi SKU khác hoặc chuyển sang hàng hóa có sẵn.',
  FORBIDDEN: 'Tài khoản hiện tại không có quyền thực hiện thao tác này.',
  INSUFFICIENT_STOCK: 'Tồn kho hiện tại không đủ cho số lượng vừa nhập.',
  KEY_CONFLICT: 'Mã gửi này đã được dùng cho một giao dịch khác đã lưu. Tạo mã gửi mới để gửi thay đổi.',
  IMAGE_INVALID: 'Ảnh đính kèm chưa hợp lệ hoặc chưa hoàn tất tải lên. Kiểm tra lại rồi thử gửi.',
  TEMPORARY: 'Kết nối tạm thời gián đoạn. Thử gửi lại với cùng mã gửi để tránh ghi trùng.',
}

export function formatCatalogError(failure: Pick<ActionFailure, 'code' | 'message'>): string {
  const detail = failure.message?.trim()
  if (detail) return detail
  return ERROR_SUMMARIES[failure.code] ?? 'Không thể hoàn tất thao tác. Vui lòng thử lại.'
}

export function todayLocalDate(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
}

export function roundScale(value: number, decimals: number): number {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

/** Parse a user-entered decimal string without silently treating blanks as zero. */
export function parseStrictDecimal(raw: string): number {
  const trimmed = raw.trim().replace(',', '.')
  if (!trimmed || !/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number.NaN
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : Number.NaN
}

export function normalizeDecimalInput(raw: string): string {
  return raw.trim().replace(',', '.')
}

export function normalizeSkuValue(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? '').trim().toUpperCase()
  return trimmed || null
}

export type ReceiptLineComputed = {
  grossBase: number
  wasteBase: number
  netDelta: number
  lineAmount: number
  unitCostBase: number
  roundsConversionToZero: boolean
}

export function computeReceiptLinePreview(input: {
  purchase_quantity: string
  conversion_factor: string
  unit_price_purchase: string
  waste_quantity_base: string
  canReportDamage: boolean
}): ReceiptLineComputed {
  const qty = parseStrictDecimal(input.purchase_quantity)
  const factor = parseStrictDecimal(input.conversion_factor)
  const price = parseStrictDecimal(input.unit_price_purchase)
  const wasteRaw = input.canReportDamage && input.waste_quantity_base.trim()
    ? parseStrictDecimal(input.waste_quantity_base)
    : 0

  const hasValidPositive = Number.isFinite(qty) && qty > 0 && Number.isFinite(factor) && factor > 0
  const grossRaw = hasValidPositive ? qty * factor : 0
  const grossBase = hasValidPositive ? roundScale(grossRaw, 3) : 0
  const roundsConversionToZero = hasValidPositive && grossBase <= 0

  const wasteBase = Number.isFinite(wasteRaw) && wasteRaw > 0 ? roundScale(wasteRaw, 3) : 0
  const netDelta = roundScale(grossBase - wasteBase, 3)
  const lineAmount = Number.isFinite(qty) && qty > 0 && Number.isFinite(price) && price >= 0
    ? roundScale(qty * price, 2)
    : 0
  const unitCostBase = grossBase > 0 && lineAmount >= 0 ? roundScale(lineAmount / grossBase, 4) : 0

  return {
    grossBase,
    wasteBase,
    netDelta,
    lineAmount,
    unitCostBase,
    roundsConversionToZero,
  }
}

export function validateReceiptTargetLink(
  requestedId: string | undefined,
  materials: MaterialRow[],
  products: ProductRow[] = [],
): { preselectedMaterial: MaterialRow | null; warning: string | null } {
  if (!requestedId) return { preselectedMaterial: null, warning: null }

  const activeMaterial = materials.find((m) => m.id === requestedId && m.is_active)
  if (activeMaterial) {
    return { preselectedMaterial: activeMaterial, warning: null }
  }

  const inactiveMaterial = materials.find((m) => m.id === requestedId && !m.is_active)
  if (inactiveMaterial) {
    return {
      preselectedMaterial: null,
      warning: `Hàng hóa "${inactiveMaterial.name}" đã ngừng hoạt động nên không thể nhập thêm.`,
    }
  }

  const product = products.find((p) => p.id === requestedId)
  if (product) {
    return {
      preselectedMaterial: null,
      warning: `Liên kết trỏ tới thành phẩm "${product.name}". Chỉ hàng hóa nguyên liệu mới có thể nhập kho.`,
    }
  }

  return {
    preselectedMaterial: null,
    warning: 'Không tìm thấy hàng hóa từ liên kết đã chọn. Vui lòng chọn hàng hóa thủ công.',
  }
}

export function shortReferenceId(id: string): string {
  return id.slice(0, 8).toUpperCase()
}

export function isUuid(value: string | undefined | null): value is string {
  return Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
}
