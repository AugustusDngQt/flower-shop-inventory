'use client'

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { ProductionCatalogWorkspace } from '@/components/production/production-catalog-workspace'
import { usePreviewStore } from '@preview/lib/preview-role-context'

function ProductionPageContent() {
  const searchParams = useSearchParams()
  const {
    caseName,
    role,
    products,
    materials,
    imageUrlsByPath,
    productionDefaults,
    recipes,
    actions,
    onDiscardMediaImage,
    onUploadMediaFiles,
  } = usePreviewStore()

  const modalParam = searchParams.get('modal') ?? undefined
  const idParam = searchParams.get('id') ?? undefined
  const productParam = searchParams.get('product') ?? undefined

  return (
    <ProductionCatalogWorkspace
      addProductAction={actions.addProduct}
      disableRouterRefresh
      imageUrlsByPath={imageUrlsByPath}
      initialId={idParam}
      initialModal={modalParam}
      initialProductId={productParam}
      key={`prod-${caseName}-${modalParam ?? ''}-${idParam ?? ''}-${productParam ?? ''}`}
      materials={materials}
      onDiscardMediaImage={onDiscardMediaImage}
      onUploadMediaFiles={onUploadMediaFiles}
      productionDefaults={productionDefaults}
      products={products}
      recipeCount={recipes.recipeCount}
      requireProductImages={false}
      role={role}
      saveProductAction={actions.saveProduct}
      saveProductImagesAction={actions.saveProductImages}
      setInventoryItemActiveAction={actions.setInventoryItemActive}
    />
  )
}

export default function PreviewProductionPage() {
  return (
    <Suspense fallback={<div className="wb-panel p-6">Đang tải sản phẩm…</div>}>
      <ProductionPageContent />
    </Suspense>
  )
}
