import path from 'node:path'
import type { NextConfig } from 'next'

const repoRoot = path.resolve(__dirname, '../..')

const previewNextConfig: NextConfig = {
  distDir: '../../.mio/next-preview',
  allowedDevOrigins: ['localhost', '127.0.0.1'],
  turbopack: {
    root: repoRoot,
    resolveAlias: {
      '@preview': './e2e/catalog-preview/src',
      '@': './src',
      '@/lib/supabase/server': './e2e/catalog-preview/src/lib/blocked-live-module.ts',
      '@/lib/supabase/client': './e2e/catalog-preview/src/lib/blocked-live-module.ts',
      '@/lib/supabase/admin': './e2e/catalog-preview/src/lib/blocked-live-module.ts',
      '@/lib/storage/r2': './e2e/catalog-preview/src/lib/blocked-live-module.ts',
      '@/lib/auth/session': './e2e/catalog-preview/src/lib/blocked-live-module.ts',
      '@/lib/media/images': './e2e/catalog-preview/src/lib/blocked-live-module.ts',
    },
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
}

export default previewNextConfig
