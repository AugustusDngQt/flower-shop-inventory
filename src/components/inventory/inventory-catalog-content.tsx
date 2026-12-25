'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { usePathname } from 'next/navigation'
import { StockCatalogWorkspace } from '@/components/inventory/stock-catalog-workspace'
import { ColdQueryLoader } from '@/components/dashboard/cold-query-loader'
import type { CatalogActions, CatalogResult, CatalogRole } from '@/lib/domain/catalog-contract'
import { DashboardReadError, catalogUrl, fetchJson, freshness, invalidateStockData, queryKeys } from '@/lib/queries/policy'
import { useSessionGate } from '@/components/dashboard/use-session-gate'

export function InventoryCatalogContent({
  userId, role, view, initialFilter, initialId, initialModal, initialQuery,
  requireProductImages, saveMaterialAction, saveProductAction, saveProductImagesAction,
  setInventoryItemActiveAction, recordFlexibleUseAction, recordStockAdjustmentAction, onDiscardMediaImage,
}: {
  userId: string; role: CatalogRole; view: 'active' | 'inactive'; initialFilter: 'all' | 'low';
  initialId?: string; initialModal?: string; initialQuery: string; requireProductImages: boolean;
  saveMaterialAction: CatalogActions['saveMaterial']; saveProductAction: CatalogActions['saveProduct'];
  saveProductImagesAction: CatalogActions['saveProductImages']; setInventoryItemActiveAction: CatalogActions['setInventoryItemActive'];
  recordFlexibleUseAction: CatalogActions['recordFlexibleUse']; recordStockAdjustmentAction: CatalogActions['recordStockAdjustment'];
  onDiscardMediaImage: (imageKey: string) => Promise<boolean>;
}) {
  const client = useQueryClient()
  const pathname = usePathname()
  const session = useSessionGate(userId, role === 'owner' ? 'OWNER' : 'EMPLOYEE', '/inventory')
  const query = useQuery({
    queryKey: queryKeys.catalog(userId, role, view),
    queryFn: async ({ signal }) => {
      const catalog = await fetchJson<CatalogResult>(catalogUrl(view), signal)
      if (role !== 'owner' || view !== 'active' || initialModal !== 'edit' || !initialId
        || catalog.materials.some((row) => row.id === initialId) || catalog.products.some((row) => row.id === initialId)) return catalog
      const extra = await fetchJson<CatalogResult>(catalogUrl('active', initialId), signal)
      return {
        ...catalog,
        materials: [...catalog.materials, ...extra.materials],
        products: [...catalog.products, ...extra.products],
        imageUrlsByPath: { ...catalog.imageUrlsByPath, ...extra.imageUrlsByPath },
      }
    },
    staleTime: freshness.catalog,
    enabled: pathname === '/inventory' && session.ready,
    refetchOnWindowFocus: true,
  })

  if (!session.ready) return session.error
    ? <div role="alert" className="garden-panel"><p>Không xác minh được phiên đăng nhập.</p><button onClick={session.retry}>Thử lại</button></div>
    : null
  if (query.error instanceof DashboardReadError && [401, 403].includes(query.error.status)) return null

  if (!query.data) {
    return <>
      <ColdQueryLoader key={query.fetchStatus} message="Đang tải kho…" pending={query.isPending && query.fetchStatus === 'fetching'} route="/inventory" />
      {query.isError ? <div role="alert" className="garden-panel"><p>Không tải được danh mục kho.</p><button onClick={() => void query.refetch()}>Thử lại</button></div> : null}
    </>
  }

  return <StockCatalogWorkspace
    imageUrlsByPath={query.data.imageUrlsByPath}
    initialFilter={initialFilter}
    initialId={initialId}
    initialModal={initialModal}
    initialQuery={initialQuery}
    materials={query.data.materials}
    onDiscardMediaImage={onDiscardMediaImage}
    products={query.data.products}
    recordFlexibleUseAction={recordFlexibleUseAction}
    recordStockAdjustmentAction={recordStockAdjustmentAction}
    requireProductImages={requireProductImages}
    role={query.data.role}
    saveMaterialAction={saveMaterialAction}
    saveProductAction={saveProductAction}
    saveProductImagesAction={saveProductImagesAction}
    setInventoryItemActiveAction={setInventoryItemActiveAction}
    view={view}
    onDataChanged={() => { void invalidateStockData(client, userId, role) }}
    disableRouterRefresh
  />
}
