import { defineConfig, devices } from '@playwright/test'
import { readLocalSupabaseConfig } from './e2e/support/local-supabase'

const supabase = readLocalSupabaseConfig()
const port = Number(process.env.PLAYWRIGHT_PORT ?? 3100)
const baseURL = `http://127.0.0.1:${port}`
// Instant navigation validation runs in the development server.
const nextServerCommand = process.env.PLAYWRIGHT_DEV_SERVER === '1' ? 'dev' : 'start'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'list' : [['list'], ['html', { open: 'never' }]],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...devices['Desktop Chrome'],
  },
  webServer: {
    command: `pnpm exec next ${nextServerCommand} --hostname 127.0.0.1 --port ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      PLAYWRIGHT_DIST_DIR: '.mio/next-e2e',
      NEXT_PUBLIC_SUPABASE_URL: supabase.apiUrl,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: supabase.publishableKey,
      SUPABASE_SERVICE_ROLE_KEY: supabase.serviceRoleKey,
      R2_ACCOUNT_ID: '',
      R2_BUCKET_NAME: '',
      R2_ACCESS_KEY_ID: '',
      R2_SECRET_ACCESS_KEY: '',
      R2_PUBLIC_BASE_URL: '',
    },
  },
})
