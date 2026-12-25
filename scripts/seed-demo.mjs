import { spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
import { runLocalSql } from './execute-local-sql.mjs'

// Demo accounts and catalog data are deliberately local-only. Never use a
// project URL or key from an environment file for this script.
const statusResult = spawnSync('pnpm', ['exec', 'supabase', 'status', '-o', 'env'], {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'pipe'],
})
if (statusResult.status !== 0) throw new Error('Start the local Supabase stack before running the demo seed.')

const localValues = new Map()
for (const line of statusResult.stdout.split(/\r?\n/)) {
  const match = line.match(/^\s*([A-Z][A-Z0-9_]*)=(.*)\s*$/)
  if (match) localValues.set(match[1], match[2].trim().replace(/^['"]|['"]$/g, ''))
}
const supabaseUrl = localValues.get('API_URL')
const serviceRoleKey = localValues.get('SECRET_KEY') ?? localValues.get('SERVICE_ROLE_KEY')
let hostname = ''
try { hostname = new URL(supabaseUrl ?? '').hostname } catch { /* checked below */ }
if (!['localhost', '127.0.0.1', '::1'].includes(hostname) || !serviceRoleKey) {
  throw new Error('Refusing to seed because the Supabase CLI did not report a local API and local service key.')
}

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const demoUsers = [
  { email: 'admin@flower-demo.example.com', password: 'FlowerAdmin2026!', name: 'Admin', role: 'OWNER' },
  { email: 'thanh.thanh@flower-demo.example.com', password: 'ThanhThanh2026!', name: 'Thanh Thanh', role: 'EMPLOYEE' },
  { email: 'thanh.huong@flower-demo.example.com', password: 'ThanhHuong2026!', name: 'Thanh Hương', role: 'EMPLOYEE' },
]

async function findUserByEmail(email) {
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) throw error
    const user = data.users.find((candidate) => candidate.email?.toLowerCase() === email)
    if (user) return user
    if (data.users.length < 1000) return null
  }
  throw new Error('Stopped searching after 20 pages of local Auth users.')
}

for (const demoUser of demoUsers) {
  const current = await findUserByEmail(demoUser.email)
  const result = current
    ? await admin.auth.admin.updateUserById(current.id, {
      password: demoUser.password, email_confirm: true, user_metadata: { display_name: demoUser.name },
    })
    : await admin.auth.admin.createUser({
      email: demoUser.email, password: demoUser.password, email_confirm: true,
      user_metadata: { display_name: demoUser.name },
    })
  if (result.error) throw result.error
}

runLocalSql('supabase/seed.sql')
