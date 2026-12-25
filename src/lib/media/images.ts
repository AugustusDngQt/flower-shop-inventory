import type { createClient } from '@/lib/supabase/server'
import { isLegacySupabaseImagePath, isR2MediaImageKey } from '@/lib/domain/media-images'
import { createMediaImagePublicUrl } from '@/lib/storage/r2'

type SupabaseClient = Awaited<ReturnType<typeof createClient>>

export function isR2MediaConfigured() {
  return Boolean(
    process.env.R2_ACCOUNT_ID
    && process.env.R2_BUCKET_NAME
    && process.env.R2_ACCESS_KEY_ID
    && process.env.R2_SECRET_ACCESS_KEY
    && process.env.R2_PUBLIC_BASE_URL,
  )
}

export async function imageUrlMap(supabase: SupabaseClient, paths: string[]) {
  const entries = await Promise.all(paths.map(async (path) => {
    try {
      if (isR2MediaImageKey(path)) return [path, createMediaImagePublicUrl(path)] as const
      if (!isLegacySupabaseImagePath(path)) return null
      const { data, error } = await supabase.storage.from('flower-shop-images').createSignedUrl(path, 3600)
      return error || !data ? null : [path, data.signedUrl] as const
    } catch {
      return null
    }
  }))
  return Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => entry !== null))
}
