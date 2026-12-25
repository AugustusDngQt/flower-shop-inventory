export const currencyFormatter = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
})

export function formatCurrency(value: number | string | null | undefined) {
  const amount = typeof value === 'string' ? Number(value) : value ?? 0
  return currencyFormatter.format(Number.isFinite(amount) ? amount : 0)
}

export function formatQuantity(value: number | string | null | undefined, maximumFractionDigits = 3) {
  const amount = typeof value === 'string' ? Number(value) : value ?? 0
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits }).format(
    Number.isFinite(amount) ? amount : 0,
  )
}

export function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(value))
}
