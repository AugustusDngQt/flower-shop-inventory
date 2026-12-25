export const MEDIA_IMAGE_MAX_BYTES = 10 * 1024 * 1024
export const MEDIA_IMAGE_MAX_COUNT = 12

export const MEDIA_IMAGE_EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const

export type MediaImageEntity = 'catalog' | 'receipts'
export type MediaImageContentType = keyof typeof MEDIA_IMAGE_EXTENSIONS

const uuidPattern = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'

export function isMediaImageEntity(value: unknown): value is MediaImageEntity {
  return value === 'catalog' || value === 'receipts'
}

export function isMediaImageContentType(value: unknown): value is MediaImageContentType {
  return typeof value === 'string' && Object.hasOwn(MEDIA_IMAGE_EXTENSIONS, value)
}

export function isR2MediaImageKey(value: unknown, entity?: MediaImageEntity): value is string {
  if (typeof value !== 'string') return false
  const prefix = entity ? entity : '(?:catalog|receipts)'
  return new RegExp(`^${prefix}/${uuidPattern}\\.(?:jpg|png|webp)$`, 'i').test(value)
}

export function isLegacySupabaseImagePath(value: unknown, entity?: MediaImageEntity): value is string {
  if (typeof value !== 'string') return false
  const prefix = entity ? entity : '(?:catalog|receipts)'
  return new RegExp(`^${prefix}/${uuidPattern}-[a-zA-Z0-9._-]{1,80}$`, 'i').test(value)
}

export function isStoredMediaImagePath(value: unknown, entity: MediaImageEntity): value is string {
  return isR2MediaImageKey(value, entity) || isLegacySupabaseImagePath(value, entity)
}
