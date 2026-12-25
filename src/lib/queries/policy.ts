import type { QueryClient } from '@tanstack/react-query'

export class DashboardReadError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
    this.name = 'DashboardReadError'
  }
}

export type DashboardSession = { userId: string; role: 'OWNER' | 'EMPLOYEE' }

export const freshness = {
  catalog: 30_000,
  stockSummary: 30_000,
  history: 60_000,
  receipts: 60_000,
  sales: 60_000,
  productionDefaults: 30_000,
  recipes: 10 * 60_000,
  reports: 2 * 60_000,
  expenses: 60_000,
} as const

export const queryKeys = {
  catalog: (userId: string, role: string, view: string, itemId?: string) =>
    ['staff', userId, role, 'catalog', view, itemId ?? null] as const,
  stockSummary: (userId: string, role: string) => ['staff', userId, role, 'stock-summary'] as const,
  history: (userId: string, role: string, itemId?: string) => ['staff', userId, role, 'history', itemId ?? null] as const,
}

export async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal, cache: 'no-store', headers: { Accept: 'application/json' } })
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: { message?: string } } | null
    throw new DashboardReadError(payload?.error?.message || 'Không tải được dữ liệu. Vui lòng thử lại.', response.status)
  }
  return response.json() as Promise<T>
}

export function catalogUrl(view: string, itemId?: string) {
  const params = new URLSearchParams(itemId ? { itemId } : { view })
  return `/api/dashboard/catalog?${params}`
}

export function invalidateStockData(client: QueryClient, userId: string, role: string) {
  return client.invalidateQueries({
    predicate: ({ queryKey }) => queryKey[0] === 'staff' && queryKey[1] === userId && queryKey[2] === role
      && ['catalog', 'stock-summary', 'history'].includes(String(queryKey[3])),
  })
}
