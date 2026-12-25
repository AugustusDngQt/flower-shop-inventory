import { redirect } from 'next/navigation'

export default function NewReceiptPage() {
  redirect('/receipts?modal=create')
}
