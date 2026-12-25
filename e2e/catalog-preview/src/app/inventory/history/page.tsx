'use client'

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { StockHistoryWorkspace } from '@/components/inventory/stock-history-table'
import { usePreviewStore } from '@preview/lib/preview-role-context'

function HistoryPageContent() {
  const searchParams = useSearchParams()
  const { caseName, history, materials, products, loadHistory } = usePreviewStore()
  const itemIdParam = searchParams.get('item_id') ?? undefined

  const filteredRows = itemIdParam
    ? history.rows.filter((r) => r.item_id === itemIdParam)
    : history.rows
  const matchedItem = itemIdParam
    ? [...materials, ...products].find((it) => it.id === itemIdParam)
    : undefined

  return (
    <StockHistoryWorkspace
      filteredItemId={itemIdParam}
      filteredItemLabel={matchedItem?.name ?? null}
      initialHistory={{ rows: filteredRows, nextCursor: history.nextCursor }}
      key={`history-${caseName}-${itemIdParam ?? 'all'}`}
      loadHistoryAction={loadHistory}
    />
  )
}

export default function PreviewInventoryHistoryPage() {
  return (
    <Suspense fallback={<div className="wb-panel p-6">Đang tải lịch sử kho…</div>}>
      <HistoryPageContent />
    </Suspense>
  )
}
