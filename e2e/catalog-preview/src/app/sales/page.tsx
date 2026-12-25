'use client'

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { SalesCatalogWorkspace } from '@/components/sales/sales-catalog-workspace'
import { usePreviewStore } from '@preview/lib/preview-role-context'

function SalesPageContent() {
  const searchParams = useSearchParams()
  const { caseName, sales, products, materials, productionDefaults, actions, loadSales } = usePreviewStore()
  const modalParam = searchParams.get('modal') ?? undefined

  return (
    <SalesCatalogWorkspace
      completeSaleAction={actions.completeSale}
      disableRouterRefresh
      initialModal={modalParam}
      initialSales={sales}
      key={`sales-${caseName}-${modalParam ?? ''}`}
      loadSalesAction={loadSales}
      makeAndSellProductAction={actions.makeAndSellProduct}
      materials={materials}
      productionDefaults={productionDefaults}
      products={products}
    />
  )
}

export default function PreviewSalesPage() {
  return (
    <Suspense fallback={<div className="wb-panel p-6">Đang tải bán hàng…</div>}>
      <SalesPageContent />
    </Suspense>
  )
}
