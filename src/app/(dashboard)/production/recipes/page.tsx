import { Suspense } from 'react'
import { PageLoader } from '@/components/ui/page-loader'
import { saveProductRecipeAction } from '@/app/(dashboard)/production/actions'
import { RecipesCatalogWorkspace } from '@/components/production/recipes-catalog-workspace'
import { requireStaff } from '@/lib/auth/session'
import { loadCatalog, loadRecipes } from '@/lib/server/stock'

export default function RecipesPage(props: Parameters<typeof RecipesPageContent>[0]) {
  return (
    <Suspense fallback={<PageLoader message="Đang tải công thức…" variant="fullscreen" />}>
      <RecipesPageContent {...props} />
    </Suspense>
  )
}

async function RecipesPageContent({
  searchParams,
}: {
  searchParams: Promise<{ modal?: string; product?: string }>
}) {
  await requireStaff('OWNER')
  const [catalog, recipesResult, query] = await Promise.all([loadCatalog(), loadRecipes(), searchParams])

  return (
    <RecipesCatalogWorkspace
      initialModal={query.modal}
      initialProductId={query.product}
      materials={catalog.materials}
      products={catalog.products}
      recipesResult={recipesResult}
      role={catalog.role}
      saveProductRecipeAction={saveProductRecipeAction}
    />
  )
}
