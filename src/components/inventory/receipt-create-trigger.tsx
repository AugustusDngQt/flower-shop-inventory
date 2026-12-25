'use client'

import type { ReactNode } from 'react'
import { usePathname, useRouter } from 'next/navigation'

export const RECEIPT_SHEET_OPEN_EVENT = 'flower-shop:open-receipt-sheet'

export function ReceiptCreateTrigger({
  className,
  title,
  children,
}: {
  className: string
  title?: string
  children: ReactNode
}) {
  const pathname = usePathname()
  const router = useRouter()

  function handleClick() {
    if (pathname === '/receipts') {
      window.dispatchEvent(new Event(RECEIPT_SHEET_OPEN_EVENT))
      return
    }

    router.push('/receipts?modal=create')
  }

  return (
    <button className={className} onClick={handleClick} title={title} type="button">
      {children}
    </button>
  )
}
