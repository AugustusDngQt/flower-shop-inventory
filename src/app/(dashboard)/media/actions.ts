'use server'

import { getCurrentStaff } from '@/lib/auth/session'
import { isR2MediaImageKey } from '@/lib/domain/media-images'
import { deleteR2MediaImage } from '@/lib/storage/r2'

export async function discardUnattachedMediaImage(imageKey: string): Promise<boolean> {
  if (!isR2MediaImageKey(imageKey)) return false
  const staff = await getCurrentStaff()
  if (!staff) return false

  const [products, receipts] = await Promise.all([
    staff.supabase.from('inventory_items').select('id').contains('image_paths', [imageKey]).limit(1),
    staff.supabase.from('purchase_receipts').select('id').contains('image_paths', [imageKey]).limit(1),
  ])
  if (products.error || receipts.error || products.data?.length || receipts.data?.length) return false

  try {
    await deleteR2MediaImage(imageKey)
    return true
  } catch {
    return false
  }
}
