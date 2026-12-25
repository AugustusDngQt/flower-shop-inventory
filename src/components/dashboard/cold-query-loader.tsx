'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { PageLoader } from '@/components/ui/page-loader'

export function ColdQueryLoader({
  pending,
  route,
  message,
}: {
  pending: boolean
  route: string
  message: string
}) {
  const pathname = usePathname()
  const [delayed, setDelayed] = useState(false)

  useEffect(() => {
    if (!pending || pathname !== route) return
    const timer = window.setTimeout(() => setDelayed(true), 150)
    return () => window.clearTimeout(timer)
  }, [pathname, pending, route])

  return delayed && pending && pathname === route
    ? <PageLoader message={message} portal={false} variant="fullscreen" />
    : null
}
