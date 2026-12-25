import { getCurrentStaff } from '@/lib/auth/session'
import {
  isMediaImageContentType,
  isMediaImageEntity,
  MEDIA_IMAGE_MAX_BYTES,
} from '@/lib/domain/media-images'
import { createMediaImageUpload } from '@/lib/storage/r2'

export async function POST(request: Request) {
  const staff = await getCurrentStaff()
  if (!staff) return Response.json({ error: 'Phiên đăng nhập đã hết hạn.' }, { status: 401 })

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Thông tin tải ảnh không hợp lệ.' }, { status: 400 })
  }

  if (!body || typeof body !== 'object') {
    return Response.json({ error: 'Thông tin tải ảnh không hợp lệ.' }, { status: 400 })
  }

  const input = body as Record<string, unknown>
  if (!isMediaImageEntity(input.entity)
    || !isMediaImageContentType(input.contentType)
    || typeof input.size !== 'number'
    || !Number.isInteger(input.size)
    || input.size < 1
    || input.size > MEDIA_IMAGE_MAX_BYTES) {
    return Response.json({ error: 'Chỉ nhận ảnh JPG, PNG hoặc WebP tối đa 10 MiB.' }, { status: 400 })
  }

  try {
    const upload = await createMediaImageUpload(input.entity, input.contentType)
    return Response.json(upload, {
      headers: { 'Cache-Control': 'private, no-store' },
    })
  } catch {
    return Response.json({ error: 'Kho ảnh Cloudflare R2 chưa sẵn sàng.' }, { status: 503 })
  }
}
