import { Suspense } from 'react'
import { PageLoader } from '@/components/ui/page-loader'
import { saveProduct, saveProductImagesAction, setInventoryItemActiveAction } from '@/app/(dashboard)/inventory/actions'
import { discardUnattachedMediaImage } from '@/app/(dashboard)/media/actions'
import { addProductAction } from '@/app/(dashboard)/production/actions'
import { ProductionCatalogWorkspace } from '@/components/production/production-catalog-workspace'
import { isR2MediaConfigured } from '@/lib/media/images'
import { requireStaff } from '@/lib/auth/session'
import { loadCatalog, loadProductionDefaults, loadRecipes } from '@/lib/server/stock'

export default function ProductionPage(props: Parameters<typeof ProductionPageContent>[0]) {
  return (
    <Suspense fallback={<PageLoader message="Đang tải sản xuất…" variant="fullscreen" />}>
      <ProductionPageContent {...props} />
    </Suspense>
  )
}

async function ProductionPageContent({
  searchParams,
}: {
  searchParams: Promise<{ modal?: string; id?: string; product?: string }>
}) {
  const [staff, catalog, productionDefaults, query] = await Promise.all([
    requireStaff(),
    loadCatalog(),
    loadProductionDefaults(),
    searchParams,
  ])
  const recipeCount = catalog.role === 'owner' ? (await loadRecipes()).recipeCount : 0

  return (
    <ProductionCatalogWorkspace
      addProductAction={addProductAction}
      imageUrlsByPath={catalog.imageUrlsByPath}
      initialId={query.id}
      initialModal={query.modal}
      initialProductId={query.product}
      materials={catalog.materials}
      onDiscardMediaImage={discardUnattachedMediaImage}
      productionDefaults={productionDefaults}
      products={catalog.products}
      recipeCount={recipeCount}
      requireProductImages={isR2MediaConfigured()}
      role={catalog.role}
      userId={staff.user.id}
      saveProductAction={saveProduct}
      saveProductImagesAction={saveProductImagesAction}
      setInventoryItemActiveAction={setInventoryItemActiveAction}
    />
  )
}
