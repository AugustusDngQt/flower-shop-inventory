import { redirect } from 'next/navigation'

export default async function EditInventoryItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  redirect(`/inventory?modal=edit&id=${id}`)
}
