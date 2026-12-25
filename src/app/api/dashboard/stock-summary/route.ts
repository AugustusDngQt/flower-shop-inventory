import { NextResponse } from 'next/server'
import { getCurrentStaff } from '@/lib/auth/session'
import { loadStockSummaryForStaff } from '@/lib/server/stock'

export async function GET() {
  const staff = await getCurrentStaff()
  if (!staff) return NextResponse.json({ error: { message: 'Vui lòng đăng nhập lại.' } }, { status: 401, headers: { 'Cache-Control': 'private, no-store' } })
  try {
    const result = await loadStockSummaryForStaff(staff)
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch {
    return NextResponse.json({ error: { message: 'Không tải được cảnh báo tồn kho.' } }, { status: 500, headers: { 'Cache-Control': 'private, no-store' } })
  }
}
