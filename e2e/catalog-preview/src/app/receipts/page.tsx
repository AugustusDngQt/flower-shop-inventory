'use client'

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { ReceiptsCatalogWorkspace } from '@/components/inventory/receipts-catalog-workspace'
import { usePreviewStore } from '@preview/lib/preview-role-context'

function ReceiptsPageContent() {
  const searchParams = useSearchParams()
  const {
    caseName,
    role,
    materials,
    products,
    receipts,
    receiptState,
    requestedItemId,
    actions,
    loadReceipts,
    onDiscardMediaImage,
    onUploadMediaFiles,
  } = usePreviewStore()

  const modalParam = searchParams.get('modal') ?? undefined
  const productParam = searchParams.get('product') ?? requestedItemId
  const receiptParam = searchParams.get('receipt') ?? undefined

  return (
    <ReceiptsCatalogWorkspace
      disableRouterRefresh
      initialModal={modalParam}
      initialNowIso="2026-12-23T12:00:00+07:00"
      initialProductId={productParam}
      initialReceiptId={receiptParam}
      initialReceiptState={receiptState}
      initialReceipts={receipts}
      key={`receipts-${caseName}-${modalParam ?? ''}-${productParam ?? ''}`}
      loadReceiptsAction={loadReceipts}
      materials={materials}
      onDiscardMediaImage={onDiscardMediaImage}
      onUploadMediaFiles={onUploadMediaFiles}
      products={products}
      receiveGoodsAction={actions.receiveGoods}
      role={role}
    />
  )
}

export default function PreviewReceiptsPage() {
  return (
    <Suspense fallback={<div className="wb-panel p-6">Đang tải phiếu nhập…</div>}>
      <ReceiptsPageContent />
    </Suspense>
  )
}
