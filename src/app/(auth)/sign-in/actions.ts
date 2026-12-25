'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export async function signIn(formData: FormData) {
  const email = String(formData.get('email') ?? '').trim().toLowerCase()
  const password = String(formData.get('password') ?? '')
  if (!email || !password || !email.includes('@')) redirect('/sign-in?error=invalid')

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) redirect('/sign-in?error=invalid')

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    await supabase.auth.signOut()
    redirect('/sign-in?error=invalid')
  }
  const { data: profile } = await supabase
    .from('profiles')
    .select('is_active')
    .eq('user_id', user.id)
    .maybeSingle()

  if (!profile?.is_active) {
    await supabase.auth.signOut()
    redirect('/sign-in?error=invalid')
  }

  redirect('/')
}
