import { Suspense } from 'react'
import {
  recordFlexibleUseAction,
  recordStockAdjustmentAction,
  saveMaterial,
  saveProduct,
  saveProductImagesAction,
  setInventoryItemActiveAction,
} from '@/app/(dashboard)/inventory/actions'
import { discardUnattachedMediaImage } from '@/app/(dashboard)/media/actions'
import { InventoryCatalogContent } from '@/components/inventory/inventory-catalog-content'
import { requireStaff } from '@/lib/auth/session'
import { isR2MediaConfigured } from '@/lib/media/images'

export default function InventoryPage(props: Parameters<typeof InventoryPageContent>[0]) {
  return (
    <Suspense fallback={null}>
      <InventoryPageContent {...props} />
    </Suspense>
  )
}

async function InventoryPageContent({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; modal?: string; id?: string; q?: string; filter?: string }>
}) {
  const [{ profile }, query] = await Promise.all([requireStaff(), searchParams])
  const isOwner = profile.role === 'OWNER'
  const view = isOwner && query.view === 'inactive' ? 'inactive' : 'active'
  return (
    <InventoryCatalogContent
      initialFilter={query.filter === 'low' ? 'low' : 'all'}
      initialId={query.id}
      initialModal={query.modal}
      initialQuery={query.q ?? ''}
      onDiscardMediaImage={discardUnattachedMediaImage}
      recordFlexibleUseAction={recordFlexibleUseAction}
      recordStockAdjustmentAction={recordStockAdjustmentAction}
      requireProductImages={isR2MediaConfigured()}
      role={isOwner ? 'owner' : 'employee'}
      saveMaterialAction={saveMaterial}
      saveProductAction={saveProduct}
      saveProductImagesAction={saveProductImagesAction}
      setInventoryItemActiveAction={setInventoryItemActiveAction}
      userId={profile.user_id}
      view={view}
    />
  )
}
