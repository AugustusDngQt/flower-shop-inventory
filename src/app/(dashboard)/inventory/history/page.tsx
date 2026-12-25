import { Suspense } from 'react'
import { PageLoader } from '@/components/ui/page-loader'
import { StockHistoryWorkspace } from '@/components/inventory/stock-history-table'
import type { HistoryOptions } from '@/lib/domain/catalog-contract'
import { loadCatalog, loadHistory } from '@/lib/server/stock'

export default function InventoryHistoryPage(props: Parameters<typeof InventoryHistoryPageContent>[0]) {
  return (
    <Suspense fallback={<PageLoader message="Đang tải lịch sử kho…" variant="fullscreen" />}>
      <InventoryHistoryPageContent {...props} />
    </Suspense>
  )
}

async function InventoryHistoryPageContent({
  searchParams,
}: {
  searchParams: Promise<{ item_id?: string }>
}) {
  const query = await searchParams
  const itemId = query.item_id?.trim() || undefined
  const [history, catalog] = await Promise.all([loadHistory({ item_id: itemId }), loadCatalog()])

  let filteredItemLabel: string | null = null
  if (itemId) {
    const activeMatch = [...catalog.materials, ...catalog.products].find((item) => item.id === itemId)
    if (activeMatch) {
      filteredItemLabel = activeMatch.name
    } else if (catalog.role === 'owner') {
      const extra = await loadCatalog({ includeItemId: itemId })
      filteredItemLabel = extra.materials[0]?.name ?? extra.products[0]?.name ?? history.rows[0]?.item_name_snapshot ?? null
    } else {
      filteredItemLabel = history.rows[0]?.item_name_snapshot ?? null
    }
  }

  async function loadHistoryAction(options: HistoryOptions) {
    'use server'
    return loadHistory(options)
  }

  return (
    <StockHistoryWorkspace
      filteredItemId={itemId}
      filteredItemLabel={filteredItemLabel}
      initialHistory={history}
      loadHistoryAction={loadHistoryAction}
    />
  )
}
