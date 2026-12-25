export function clearModalQueryParams() {
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  const keys = ['modal', 'id', 'product', 'error'] as const
  let changed = false
  for (const key of keys) {
    if (url.searchParams.has(key)) {
      url.searchParams.delete(key)
      changed = true
    }
  }
  if (!changed) return
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
}
