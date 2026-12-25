import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export function runLocalSql(sqlFile) {
  const status = spawnSync('pnpm', ['exec', 'supabase', 'status', '-o', 'env'], { encoding: 'utf8' })
  if (status.status !== 0) throw new Error('Start the local Supabase stack before running a seed.')
  const values = new Map()
  for (const line of status.stdout.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z][A-Z0-9_]*)=(.*)\s*$/)
    if (match) values.set(match[1], match[2].trim().replace(/^['"]|['"]$/g, ''))
  }
  let hostname = ''
  try { hostname = new URL(values.get('API_URL') ?? '').hostname } catch { /* checked below */ }
  if (!['localhost', '127.0.0.1', '::1'].includes(hostname)) throw new Error('Refusing SQL seed without a loopback Supabase API.')

  const config = readFileSync(resolve(process.cwd(), 'supabase/config.jsonc'), 'utf8')
  const projectId = config.match(/"project_id"\s*:\s*"([^"]+)"/)?.[1]
  if (!projectId || !/^[a-z0-9-]+$/i.test(projectId)) throw new Error('Local Supabase project ID is invalid.')
  const container = `supabase_db_${projectId}`
  const running = spawnSync('docker', ['inspect', '--format', '{{.State.Running}}', container], { encoding: 'utf8' })
  if (running.status !== 0 || running.stdout.trim() !== 'true') throw new Error('The configured local Supabase database container is not running.')

  const fullPath = resolve(process.cwd(), sqlFile)
  const result = spawnSync('docker', ['exec', '-i', container, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], {
    input: readFileSync(fullPath, 'utf8'), encoding: 'utf8',
  })
  if (result.stdout) process.stdout.write(result.stdout)
  if (result.stderr) process.stderr.write(result.stderr)
  if (result.status !== 0) throw new Error(`Local SQL seed failed (${result.status ?? 'no status'}).`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const sqlFile = process.argv[2]
  if (!sqlFile) throw new Error('Pass a SQL file path to execute against local Supabase.')
  runLocalSql(sqlFile)
}
