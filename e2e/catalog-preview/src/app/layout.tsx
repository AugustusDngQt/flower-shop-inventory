import type { Metadata } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { ThemeProvider } from '@/components/theme/theme-provider'
import { TooltipProvider } from '@/components/ui/tooltip'
import { PreviewShell } from '@preview/components/preview-shell'
import { PreviewStoreProvider } from '@preview/lib/preview-role-context'
import '@preview/app/globals.css'

const previewSans = Geist({
  variable: '--font-preview-sans',
  subsets: ['latin'],
})

const previewMono = Geist_Mono({
  variable: '--font-preview-mono',
  subsets: ['latin'],
})

export const metadata: Metadata = {
  title: 'Lá & Hoa · Preview UI (Cô lập)',
  description: 'Môi trường xem thử giao diện và luồng thao tác tách biệt hoàn toàn khỏi Supabase và R2.',
}

export default function PreviewRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html className={`${previewSans.variable} ${previewMono.variable} h-full antialiased`} lang="vi">
      <body className="min-h-full">
        <ThemeProvider>
          <TooltipProvider>
            <PreviewStoreProvider>
              <PreviewShell>{children}</PreviewShell>
            </PreviewStoreProvider>
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
