import { Suspense } from 'react'
import { discardUnattachedMediaImage } from '@/app/(dashboard)/media/actions'
import { receiveGoodsAction } from '@/app/(dashboard)/receipts/actions'
import { ReceiptsCatalogWorkspace } from '@/components/inventory/receipts-catalog-workspace'
import { PageLoader } from '@/components/ui/page-loader'
import { requireStaff } from '@/lib/auth/session'
import type { ReceiptOptions } from '@/lib/domain/catalog-contract'
import { loadCatalog, loadReceipts } from '@/lib/server/stock'

function vnMonthBounds(now: Date) {
  const localYmd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(now)
  const [yearStr, monthStr] = localYmd.split('-')
  const year = Number(yearStr)
  const month = Number(monthStr)
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return {
    from: `${yearStr}-${monthStr}-01`,
    to: `${yearStr}-${monthStr}-${String(lastDay).padStart(2, '0')}`,
    allTo: `${year + 1}-12-31`,
  }
}

type ReceiptsPageProps = {
  searchParams: Promise<{ modal?: string; product?: string; receipt?: string }>
}

export default function ReceiptsPage({ searchParams }: ReceiptsPageProps) {
  return (
    <Suspense fallback={<PageLoader message="Đang tải phiếu nhập…" variant="fullscreen" />}>
      <ReceiptsPageContent searchParams={searchParams} />
    </Suspense>
  )
}

async function ReceiptsPageContent({ searchParams }: ReceiptsPageProps) {
  const [staff, query] = await Promise.all([requireStaff(), searchParams])
  const now = new Date()
  const bounds = vnMonthBounds(now)
  const [catalog, monthReceipts] = await Promise.all([
    loadCatalog(),
    loadReceipts({ from: bounds.from, to: bounds.to }),
  ])

  const needsAllFallback =
    monthReceipts.rows.length === 0
    || (Boolean(query.receipt) && !monthReceipts.rows.some((row) => row.id === query.receipt))
  const initialReceipts = needsAllFallback
    ? await loadReceipts({ from: '2020-01-01', to: bounds.allTo })
    : monthReceipts

  async function loadReceiptsAction(options: ReceiptOptions) {
    'use server'
    return loadReceipts(options)
  }

  return (
    <ReceiptsCatalogWorkspace
      initialDatePreset={needsAllFallback ? 'all' : 'this-month'}
      initialModal={query.modal}
      initialNowIso={now.toISOString()}
      initialProductId={query.product}
      initialReceiptId={query.receipt}
      initialReceiptQuery={needsAllFallback
        ? { from: '2020-01-01', to: bounds.allTo }
        : { from: bounds.from, to: bounds.to }}
      initialReceipts={initialReceipts}
      loadReceiptsAction={loadReceiptsAction}
      materials={catalog.materials}
      onDiscardMediaImage={discardUnattachedMediaImage}
      products={catalog.products}
      receiveGoodsAction={receiveGoodsAction}
      role={catalog.role}
      userId={staff.user.id}
    />
  )
}
