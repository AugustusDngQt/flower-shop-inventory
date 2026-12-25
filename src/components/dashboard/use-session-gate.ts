'use client'

import { useEffect, useMemo } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { DashboardReadError, fetchJson, type DashboardSession } from '@/lib/queries/policy'

export function useSessionGate(userId: string, role: string, route: string) {
  const pathname = usePathname()
  const router = useRouter()
  const client = useQueryClient()
  const queryKey = useMemo(() => ['dashboard-session', userId, role, route] as const, [role, route, userId])
  const active = pathname === route
  const session = useQuery({
    queryKey,
    queryFn: ({ signal }) => fetchJson<DashboardSession>('/api/dashboard/session', signal),
    enabled: active,
    staleTime: 0,
    retry: false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  })

  useEffect(() => {
    if (!active) {
      client.removeQueries({ queryKey })
      return
    }
    const unauthorized = session.error instanceof DashboardReadError && [401, 403].includes(session.error.status)
    if (unauthorized || (session.data && (session.data.userId !== userId || session.data.role !== role))) {
      client.clear()
      router.replace('/sign-in')
    }
  }, [active, client, queryKey, role, router, session.data, session.error, userId])

  return {
    active,
    ready: session.isSuccess && session.data.userId === userId && session.data.role === role,
    error: session.error,
    retry: () => void session.refetch(),
  }
}
