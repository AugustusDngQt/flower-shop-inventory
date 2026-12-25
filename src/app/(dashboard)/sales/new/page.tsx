import { redirect } from 'next/navigation'

export default async function NewSalePage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const { mode } = await searchParams
  redirect(mode === 'made-to-order' ? '/sales?modal=made' : '/sales?modal=create')
}
