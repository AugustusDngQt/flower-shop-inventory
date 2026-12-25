import { Suspense } from 'react'
import { PageLoader } from '@/components/ui/page-loader'
import { completeSaleAction, makeAndSellProductAction } from '@/app/(dashboard)/sales/actions'
import { SalesCatalogWorkspace } from '@/components/sales/sales-catalog-workspace'
import type { SalesOptions } from '@/lib/domain/catalog-contract'
import { requireStaff } from '@/lib/auth/session'
import { loadCatalog, loadProductionDefaults, loadSales } from '@/lib/server/stock'

export default function SalesPage(props: Parameters<typeof SalesPageContent>[0]) {
  return (
    <Suspense fallback={<PageLoader message="Đang tải bán hàng…" variant="fullscreen" />}>
      <SalesPageContent {...props} />
    </Suspense>
  )
}

async function SalesPageContent({
  searchParams,
}: {
  searchParams: Promise<{ modal?: string; mode?: string }>
}) {
  const [staff, catalog, salesResult, productionDefaults, query] = await Promise.all([
    requireStaff(),
    loadCatalog(),
    loadSales(),
    loadProductionDefaults(),
    searchParams,
  ])

  async function loadSalesAction(options: SalesOptions) {
    'use server'
    return loadSales(options)
  }

  return (
    <SalesCatalogWorkspace
      completeSaleAction={completeSaleAction}
      initialModal={query.modal ?? (query.mode === 'made-to-order' ? 'made' : undefined)}
      initialSales={salesResult}
      loadSalesAction={loadSalesAction}
      makeAndSellProductAction={makeAndSellProductAction}
      materials={catalog.materials}
      productionDefaults={productionDefaults}
      products={catalog.products}
      role={catalog.role}
      userId={staff.user.id}
    />
  )
}
