import path from 'node:path'
import { defineConfig, devices } from '@playwright/test'

const repoRoot = path.resolve(__dirname, '../..')
const baseURL = 'http://127.0.0.1:3110'

export default defineConfig({
  testDir: '..',
  testMatch: /(?:catalog-preview\/tests|catalog-ui)\/.*\.preview\.ts$/,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...devices['Desktop Chrome'],
  },
  webServer: {
    command: 'pnpm exec next dev e2e/catalog-preview --hostname 127.0.0.1 --port 3110',
    cwd: repoRoot,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: '',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '',
      SUPABASE_SERVICE_ROLE_KEY: '',
      R2_ACCOUNT_ID: '',
      R2_BUCKET_NAME: '',
      R2_ACCESS_KEY_ID: '',
      R2_SECRET_ACCESS_KEY: '',
      R2_PUBLIC_BASE_URL: '',
    },
  },
})
