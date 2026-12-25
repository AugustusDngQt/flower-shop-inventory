import { redirect } from 'next/navigation'

export default function NewInventoryItemPage() {
  redirect('/inventory?modal=create')
}
