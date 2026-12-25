'use client'

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { RecipesCatalogWorkspace } from '@/components/production/recipes-catalog-workspace'
import { usePreviewStore } from '@preview/lib/preview-role-context'

function RecipesPageContent() {
  const searchParams = useSearchParams()
  const { caseName, role, recipes, products, materials, actions } = usePreviewStore()

  const modalParam = searchParams.get('modal') ?? undefined
  const productParam = searchParams.get('product') ?? undefined

  return (
    <RecipesCatalogWorkspace
      disableRouterRefresh
      initialModal={modalParam}
      initialProductId={productParam}
      key={`recipes-${caseName}-${modalParam ?? ''}-${productParam ?? ''}`}
      materials={materials}
      products={products}
      recipesResult={recipes}
      role={role}
      saveProductRecipeAction={actions.saveProductRecipe}
    />
  )
}

export default function PreviewRecipesPage() {
  return (
    <Suspense fallback={<div className="wb-panel p-6">Đang tải công thức…</div>}>
      <RecipesPageContent />
    </Suspense>
  )
}
