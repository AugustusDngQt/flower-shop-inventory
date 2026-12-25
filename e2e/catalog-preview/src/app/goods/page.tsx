'use client'

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { GoodsCatalogWorkspace } from '@/components/goods/goods-catalog-workspace'
import { usePreviewStore } from '@preview/lib/preview-role-context'

function GoodsPageContent() {
  const searchParams = useSearchParams()
  const {
    caseName,
    role,
    materials,
    products,
    imageUrlsByPath,
    receiptState,
    requestedItemId,
    actions,
    loadMaterialHistory,
    onDiscardMediaImage,
    onUploadMediaFiles,
  } = usePreviewStore()

  const modalParam = searchParams.get('modal') ?? undefined
  const idParam = searchParams.get('id') ?? undefined
  const productParam = searchParams.get('product') ?? requestedItemId

  return (
    <GoodsCatalogWorkspace
      disableRouterRefresh
      imageUrlsByPath={imageUrlsByPath}
      initialId={idParam}
      initialModal={modalParam}
      initialProductId={productParam}
      initialReceiptState={receiptState}
      key={`goods-${caseName}-${modalParam ?? ''}-${productParam ?? ''}`}
      loadMaterialHistory={loadMaterialHistory}
      materials={materials}
      onDiscardMediaImage={onDiscardMediaImage}
      onUploadMediaFiles={onUploadMediaFiles}
      products={products}
      receiveGoodsAction={actions.receiveGoods}
      role={role}
      saveMaterialAction={actions.saveMaterial}
      saveProductImagesAction={actions.saveProductImages}
      setInventoryItemActiveAction={actions.setInventoryItemActive}
      setFlexibleMaterialQuantityAction={actions.setFlexibleMaterialQuantity}
    />
  )
}

export default function PreviewGoodsPage() {
  return (
    <Suspense fallback={<div className="wb-panel p-6">Đang tải hàng hóa…</div>}>
      <GoodsPageContent />
    </Suspense>
  )
}
