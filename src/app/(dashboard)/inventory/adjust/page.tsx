import { redirect } from 'next/navigation'

export default async function StockAdjustmentPage() {
  redirect('/inventory?modal=adjust')
}
