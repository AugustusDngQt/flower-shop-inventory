import { redirect } from 'next/navigation'

export default function NewProductionPage() {
  redirect('/production?modal=add')
}
