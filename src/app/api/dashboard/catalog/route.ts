import { NextResponse, type NextRequest } from 'next/server'
import { getCurrentStaff } from '@/lib/auth/session'
import { loadCatalogForStaff } from '@/lib/server/stock'

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

export async function GET(request: NextRequest) {
  const staff = await getCurrentStaff()
  if (!staff) return json({ error: { message: 'Vui lòng đăng nhập lại.' } }, 401)

  const params = request.nextUrl.searchParams
  if (params.getAll('view').length > 1 || params.getAll('itemId').length > 1) {
    return json({ error: { message: 'Tham số danh mục bị lặp.' } }, 400)
  }
  const view = params.get('view') ?? 'active'
  const itemId = params.get('itemId') ?? undefined
  if ([...params.keys()].some((key) => !['view', 'itemId'].includes(key))
    || (view !== 'active' && view !== 'inactive') || (itemId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(itemId))
    || (itemId && params.has('view'))
  ) {
    return json({ error: { message: 'Yêu cầu dữ liệu không hợp lệ hoặc không được phép.' } }, 400)
  }
  if ((view === 'inactive' || itemId) && staff.profile.role !== 'OWNER') {
    return json({ error: { message: 'Bạn không có quyền xem danh mục này.' } }, 403)
  }

  try {
    const result = await loadCatalogForStaff(staff, itemId ? { includeItemId: itemId } : { view })
    return json(result)
  } catch {
    return json({ error: { message: 'Không tải được danh mục. Vui lòng thử lại.' } }, 500)
  }
}
