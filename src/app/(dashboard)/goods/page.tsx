import { Suspense } from 'react'
import { saveMaterial, saveProductImagesAction, setFlexibleMaterialQuantityAction, setInventoryItemActiveAction } from '@/app/(dashboard)/inventory/actions'
import { discardUnattachedMediaImage } from '@/app/(dashboard)/media/actions'
import { receiveGoodsAction } from '@/app/(dashboard)/receipts/actions'
import { GoodsCatalogContent } from '@/components/goods/goods-catalog-content'
import { requireStaff } from '@/lib/auth/session'
import { loadHistory } from '@/lib/server/stock'

export default function GoodsPage(props: Parameters<typeof GoodsPageContent>[0]) {
  return (
    <Suspense fallback={null}>
      <GoodsPageContent {...props} />
    </Suspense>
  )
}

async function GoodsPageContent({
  searchParams,
}: {
  searchParams: Promise<{ modal?: string; id?: string; product?: string }>
}) {
  const [{ user, profile }, query] = await Promise.all([requireStaff(), searchParams])

  async function loadMaterialHistory(materialId: string) {
    'use server'
    const result = await loadHistory({ item_id: materialId })
    return result.rows
  }

  return (
    <GoodsCatalogContent
      initialId={query.id}
      initialModal={query.modal}
      initialProductId={query.product}
      loadMaterialHistory={loadMaterialHistory}
      onDiscardMediaImage={discardUnattachedMediaImage}
      receiveGoodsAction={receiveGoodsAction}
      role={profile.role === 'OWNER' ? 'owner' : 'employee'}
      saveMaterialAction={saveMaterial}
      saveProductImagesAction={saveProductImagesAction}
      setInventoryItemActiveAction={setInventoryItemActiveAction}
      setFlexibleMaterialQuantityAction={setFlexibleMaterialQuantityAction}
      userId={user.id}
    />
  )
}
