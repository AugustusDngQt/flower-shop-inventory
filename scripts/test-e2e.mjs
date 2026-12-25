import { execFileSync, spawnSync } from 'node:child_process'

function readLocalConfig() {
  const workdir = process.env.E2E_SUPABASE_WORKDIR?.trim()
  const args = ['exec', 'supabase', 'status', ...(workdir ? ['--workdir', workdir] : []), '-o', 'env']
  const output = execFileSync('pnpm', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  const values = new Map()
  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z][A-Z0-9_]*)=(.*)\s*$/)
    if (match) values.set(match[1], match[2].trim().replace(/^['"]|['"]$/g, ''))
  }

  const apiUrl = values.get('API_URL') ?? ''
  if (!['localhost', '127.0.0.1', '::1'].includes(new URL(apiUrl).hostname)) {
    throw new Error('Refusing E2E build because Supabase API is not local.')
  }
  const publishableKey = values.get('PUBLISHABLE_KEY') ?? values.get('ANON_KEY') ?? ''
  const serviceRoleKey = values.get('SECRET_KEY') ?? values.get('SERVICE_ROLE_KEY') ?? ''
  if (!publishableKey || !serviceRoleKey) throw new Error('Local Supabase status is missing required keys.')
  return { apiUrl, publishableKey, serviceRoleKey }
}

function run(args, env) {
  const result = spawnSync('pnpm', args, { env, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

const local = readLocalConfig()
const env = {
  ...process.env,
  PLAYWRIGHT_DIST_DIR: '.mio/next-e2e',
  NEXT_PUBLIC_SUPABASE_URL: local.apiUrl,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: local.publishableKey,
  SUPABASE_SERVICE_ROLE_KEY: local.serviceRoleKey,
  R2_ACCOUNT_ID: '',
  R2_BUCKET_NAME: '',
  R2_ACCESS_KEY_ID: '',
  R2_SECRET_ACCESS_KEY: '',
  R2_PUBLIC_BASE_URL: '',
}

run(['exec', 'next', 'build'], env)
run(['exec', 'playwright', 'test', ...process.argv.slice(2)], env)
