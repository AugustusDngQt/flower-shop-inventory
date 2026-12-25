import type { ActionFailure, CatalogErrorCode } from '@/lib/domain/catalog-contract'

export function formText(formData: FormData, key: string): string {
  const value = formData.get(key)
  return typeof value === 'string' ? value.trim() : ''
}

export function formDecimal(formData: FormData, key: string, optional = false): number | null {
  const raw = formText(formData, key)
  if (!raw && optional) return null
  if (!raw || !/^-?\d+(?:\.\d+)?$/.test(raw)) return Number.NaN
  const value = Number(raw)
  return Number.isFinite(value) ? value : Number.NaN
}

export function formJson<T>(formData: FormData, key: string): T | null {
  try {
    return JSON.parse(formText(formData, key)) as T
  } catch {
    return null
  }
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}

export function failure(code: CatalogErrorCode, message: string, retryable = false): ActionFailure {
  return { ok: false, code, message, retryable }
}

export function mutationFailure(error: { code?: string; details?: string | null; message?: string } | null): ActionFailure {
  const details = error?.details ?? ''
  const [indicated, lineId] = details.split(':')
  const known: CatalogErrorCode[] = ['INVALID_LINE', 'PRICE_BELOW_COST', 'WRONG_KIND', 'INACTIVE', 'DUPLICATE_LINE', 'DUPLICATE_SKU', 'FORBIDDEN', 'INSUFFICIENT_STOCK', 'KEY_CONFLICT', 'IMAGE_INVALID', 'TEMPORARY']
  const code = known.find((candidate) => candidate === indicated)
  if (code) {
    const result = failure(code, safeMessage(code), code === 'TEMPORARY')
    if (lineId && isUuid(lineId)) {
      result.line_id = lineId
      if (code === 'DUPLICATE_SKU') result.field = 'new_material.sku'
      if (code === 'INACTIVE' || code === 'WRONG_KIND') result.field = 'material_id'
    }
    return result
  }
  if (error?.code === '42501') return failure('FORBIDDEN', safeMessage('FORBIDDEN'))
  if (error?.code === '23514') return failure('INSUFFICIENT_STOCK', safeMessage('INSUFFICIENT_STOCK'))
  if (error?.code === '23505') return failure('DUPLICATE_SKU', safeMessage('DUPLICATE_SKU'))
  if (error?.code === 'P0002') return failure('INACTIVE', safeMessage('INACTIVE'))
  if (error?.code === '22023') return failure('INVALID_LINE', safeMessage('INVALID_LINE'))
  return failure('TEMPORARY', safeMessage('TEMPORARY'), true)
}

function safeMessage(code: CatalogErrorCode) {
  const messages: Record<CatalogErrorCode, string> = {
    INVALID_LINE: 'Kiểm tra lại dữ liệu đã nhập.', PRICE_BELOW_COST: 'Giá bán mỗi đơn vị phải cao hơn giá vốn ước tính mỗi sản phẩm.', WRONG_KIND: 'Mặt hàng không thuộc loại được phép cho thao tác này.',
    INACTIVE: 'Mặt hàng không còn hoạt động.', DUPLICATE_LINE: 'Mã dòng bị trùng.', DUPLICATE_SKU: 'SKU đã tồn tại.',
    FORBIDDEN: 'Tài khoản không có quyền thực hiện thao tác này.', INSUFFICIENT_STOCK: 'Tồn kho không đủ.',
    KEY_CONFLICT: 'Mã gửi đã được dùng với dữ liệu khác.', IMAGE_INVALID: 'Ảnh không hợp lệ.',
    TEMPORARY: 'Không thể lưu lúc này. Thử lại với cùng mã gửi.',
  }
  return messages[code]
}
