'use client'

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { StockCatalogWorkspace } from '@/components/inventory/stock-catalog-workspace'
import { usePreviewStore } from '@preview/lib/preview-role-context'

function InventoryPageContent() {
  const searchParams = useSearchParams()
  const {
    caseName,
    role,
    materials,
    products,
    imageUrlsByPath,
    actions,
    onDiscardMediaImage,
    onUploadMediaFiles,
  } = usePreviewStore()

  const modalParam = searchParams.get('modal') ?? undefined
  const idParam = searchParams.get('id') ?? undefined
  const viewParam = searchParams.get('view') === 'inactive' ? 'inactive' : 'active'
  const queryParam = searchParams.get('q') ?? ''
  const filterParam = searchParams.get('filter') === 'low' ? 'low' : 'all'

  return (
    <StockCatalogWorkspace
      disableRouterRefresh
      imageUrlsByPath={imageUrlsByPath}
      initialFilter={filterParam}
      initialId={idParam}
      initialModal={modalParam}
      initialQuery={queryParam}
      key={`inv-${caseName}-${viewParam}-${modalParam ?? ''}-${idParam ?? ''}-${filterParam}-${queryParam}`}
      materials={materials}
      onDiscardMediaImage={onDiscardMediaImage}
      onUploadMediaFiles={onUploadMediaFiles}
      products={products}
      recordFlexibleUseAction={actions.recordFlexibleUse}
      recordStockAdjustmentAction={actions.recordStockAdjustment}
      requireProductImages={false}
      role={role}
      saveMaterialAction={actions.saveMaterial}
      saveProductAction={actions.saveProduct}
      saveProductImagesAction={actions.saveProductImages}
      setInventoryItemActiveAction={actions.setInventoryItemActive}
      view={viewParam}
    />
  )
}

export default function PreviewInventoryPage() {
  return (
    <Suspense fallback={<div className="wb-panel p-6">Đang tải kho…</div>}>
      <InventoryPageContent />
    </Suspense>
  )
}
