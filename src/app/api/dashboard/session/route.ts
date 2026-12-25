import { NextResponse } from 'next/server'
import { getCurrentStaff } from '@/lib/auth/session'

export async function GET() {
  const staff = await getCurrentStaff()
  if (!staff) return NextResponse.json({ error: { message: 'Vui lòng đăng nhập lại.' } }, { status: 401, headers: { 'Cache-Control': 'private, no-store' } })
  return NextResponse.json({ userId: staff.user.id, role: staff.profile.role }, { headers: { 'Cache-Control': 'private, no-store' } })
}
