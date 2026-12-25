import { execFileSync } from 'node:child_process'

export type LocalSupabaseConfig = {
  apiUrl: string
  publishableKey: string
  serviceRoleKey: string
}

export function readLocalSupabaseConfig(): LocalSupabaseConfig {
  const workdir = process.env.E2E_SUPABASE_WORKDIR?.trim()
  const args = ['exec', 'supabase', 'status', ...(workdir ? ['--workdir', workdir] : []), '-o', 'env']
  let status: string
  try {
    status = execFileSync('pnpm', args, {
      cwd: process.cwd(),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch {
    const targetHint = workdir ? ` --workdir ${workdir}` : ''
    throw new Error(`Start local Supabase first with \`pnpm exec supabase start${targetHint}\`; browser tests never connect to the linked project.`)
  }

  const values = new Map<string, string>()
  for (const line of status.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z][A-Z0-9_]*)=(.*)\s*$/)
    if (!match) continue
    values.set(match[1], match[2].trim().replace(/^['"]|['"]$/g, ''))
  }

  const apiUrl = values.get('API_URL') ?? ''
  let hostname = ''
  try {
    hostname = new URL(apiUrl).hostname
  } catch {
    // The validation below reports missing or invalid local CLI output.
  }
  if (!['localhost', '127.0.0.1', '::1'].includes(hostname)) {
    throw new Error(`Refusing E2E tests because Supabase API is not local: ${apiUrl || 'missing API_URL'}`)
  }

  const publishableKey = values.get('PUBLISHABLE_KEY') ?? values.get('ANON_KEY') ?? ''
  const serviceRoleKey = values.get('SECRET_KEY') ?? values.get('SERVICE_ROLE_KEY') ?? ''
  if (!publishableKey || !serviceRoleKey) {
    throw new Error('Local Supabase status did not provide a publishable/anon key and service-role/secret key.')
  }

  return { apiUrl, publishableKey, serviceRoleKey }
}
