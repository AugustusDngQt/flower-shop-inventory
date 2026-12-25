import { redirect } from 'next/navigation'

export default async function FlexibleUsePage() {
  redirect('/inventory?modal=use')
}
