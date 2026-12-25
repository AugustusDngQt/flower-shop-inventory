'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createClient } from '@/lib/supabase/client'

export function DashboardQueryProvider({ children, userId }: { children: ReactNode; userId: string }) {
  const router = useRouter()
  const [client] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        gcTime: 15 * 60_000,
        retry: 1,
        refetchOnWindowFocus: false,
        refetchOnReconnect: true,
      },
      mutations: { retry: false },
    },
  }))

  useEffect(() => {
    const supabase = createClient()
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || (session?.user && session.user.id !== userId)) {
        client.clear()
        router.replace('/sign-in')
      }
    })
    return () => subscription.unsubscribe()
  }, [client, router, userId])

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}
