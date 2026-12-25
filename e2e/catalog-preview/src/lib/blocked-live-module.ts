/**
 * Preview isolation guard: blocks accidental live Supabase, R2, or auth session imports
 * when running the isolated UI preview host on port 3110.
 */
function blocked(name: string): never {
  throw new Error(`Preview isolation error: live module "${name}" must not be invoked in catalog-preview.`)
}

export async function createClient() {
  return blocked('@/lib/supabase/server|client')
}

export function createAdminClient() {
  return blocked('@/lib/supabase/admin')
}

export async function getCurrentStaff() {
  return null
}

export async function requireStaff() {
  return blocked('@/lib/auth/session')
}

export async function verifyR2MediaImage() {
  return blocked('@/lib/storage/r2')
}

export async function deleteR2MediaImage() {
  return blocked('@/lib/storage/r2')
}

export async function createMediaImageUpload() {
  return blocked('@/lib/storage/r2')
}

export async function imageUrlMap() {
  return {}
}
