'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { usePathname } from 'next/navigation'
import { ColdQueryLoader } from '@/components/dashboard/cold-query-loader'
import { GoodsCatalogWorkspace } from '@/components/goods/goods-catalog-workspace'
import type { CatalogActions, CatalogResult, CatalogRole, HistoryRow, UUID } from '@/lib/domain/catalog-contract'
import { DashboardReadError, catalogUrl, fetchJson, freshness, invalidateStockData, queryKeys } from '@/lib/queries/policy'
import { useSessionGate } from '@/components/dashboard/use-session-gate'

export function GoodsCatalogContent({
  userId, role, initialId, initialModal, initialProductId, receiveGoodsAction,
  saveMaterialAction, saveProductImagesAction, setInventoryItemActiveAction, setFlexibleMaterialQuantityAction,
  loadMaterialHistory, onDiscardMediaImage,
}: {
  userId: string; role: CatalogRole; initialId?: string; initialModal?: string; initialProductId?: string;
  receiveGoodsAction: CatalogActions['receiveGoods']; saveMaterialAction: CatalogActions['saveMaterial'];
  saveProductImagesAction: CatalogActions['saveProductImages']; setInventoryItemActiveAction: CatalogActions['setInventoryItemActive'];
  setFlexibleMaterialQuantityAction: CatalogActions['setFlexibleMaterialQuantity'];
  loadMaterialHistory: (materialId: UUID) => Promise<HistoryRow[]>;
  onDiscardMediaImage: (imageKey: string) => Promise<boolean>;
}) {
  const client = useQueryClient()
  const pathname = usePathname()
  const session = useSessionGate(userId, role === 'owner' ? 'OWNER' : 'EMPLOYEE', '/goods')
  const query = useQuery({
    queryKey: queryKeys.catalog(userId, role, 'active'),
    queryFn: ({ signal }) => fetchJson<CatalogResult>(catalogUrl('active'), signal),
    staleTime: freshness.catalog,
    enabled: pathname === '/goods' && session.ready,
    refetchOnWindowFocus: true,
  })

  if (!session.ready) return session.error
    ? <div role="alert" className="garden-panel"><p>Không xác minh được phiên đăng nhập.</p><button onClick={session.retry}>Thử lại</button></div>
    : null
  if (query.error instanceof DashboardReadError && [401, 403].includes(query.error.status)) return null

  if (!query.data) {
    return <>
      <ColdQueryLoader key={query.fetchStatus} message="Đang tải hàng hóa…" pending={query.isPending && query.fetchStatus === 'fetching'} route="/goods" />
      {query.isError ? <div role="alert" className="garden-panel"><p>Không tải được danh mục hàng hóa.</p><button onClick={() => void query.refetch()}>Thử lại</button></div> : null}
    </>
  }

  return <GoodsCatalogWorkspace
    imageUrlsByPath={query.data.imageUrlsByPath}
    initialId={initialId}
    initialModal={initialModal}
    initialProductId={initialProductId}
    loadMaterialHistory={loadMaterialHistory}
    materials={query.data.materials}
    onDiscardMediaImage={onDiscardMediaImage}
    products={query.data.products}
    receiveGoodsAction={receiveGoodsAction}
    role={query.data.role}
    saveMaterialAction={saveMaterialAction}
    saveProductImagesAction={saveProductImagesAction}
    setInventoryItemActiveAction={setInventoryItemActiveAction}
    setFlexibleMaterialQuantityAction={setFlexibleMaterialQuantityAction}
    onDataChanged={() => { void invalidateStockData(client, userId, role) }}
    disableRouterRefresh
  />
}
