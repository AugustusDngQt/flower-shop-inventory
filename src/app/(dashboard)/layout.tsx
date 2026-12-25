import type { ReactNode } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { Suspense } from 'react'
import { Languages, Settings } from 'lucide-react'
import { AccountMenu } from '@/components/dashboard/account-menu'
import { DashboardNavigation } from '@/components/dashboard/dashboard-navigation'
import { DashboardBreadcrumb } from '@/components/dashboard/dashboard-breadcrumb'
import { DashboardSearch } from '@/components/dashboard/dashboard-search'
import { SidebarToggle } from '@/components/dashboard/sidebar-toggle'
import { ThemePicker } from '@/components/theme/theme-picker'
import { PageLoader } from '@/components/ui/page-loader'
import { requireStaff } from '@/lib/auth/session'
import { DashboardQueryProvider } from '@/components/dashboard/query-provider'
import { StockNotification } from '@/components/dashboard/stock-notification'
import { signOut } from './actions'
import styles from './dashboard-shell.module.css'

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<DashboardLoading />}><DashboardShell>{children}</DashboardShell></Suspense>
}

async function DashboardShell({ children }: { children: ReactNode }) {
  const { user, profile } = await requireStaff()

  const displayName = profile.display_name || user.email || 'Nhân viên'
  const initials = displayName.trim().split(/\s+/).slice(-2).map((part) => part[0]).join('').toUpperCase() || 'NV'

  return (
    <DashboardQueryProvider key={`${user.id}:${profile.role}`} userId={user.id}>
    <div className="app-shell garden-shell">
      <aside className={`${styles.sidebar} sidebar garden-sidebar`}>
        <Link className="brand" href="/" aria-label="JangMi Flower Boutique, về trang chủ">
          <Image
            alt="JangMi Flower Boutique"
            className="brand-logo brand-logo-horizontal"
            height={535}
            priority
            src="/assets/logo/logo-horizontal.png"
            width={1200}
          />
          <Image
            alt=""
            className="brand-logo-square"
            height={860}
            src="/assets/logo/JM-monogram-transparent.png"
            width={1002}
          />
        </Link>

        <DashboardNavigation role={profile.role} />
        <AccountMenu
          displayName={displayName}
          email={user.email ?? undefined}
          initials={initials}
          roleLabel={profile.role === 'OWNER' ? 'Chủ cửa hàng' : 'Nhân viên'}
          signOutAction={signOut}
        />
      </aside>

      <main className="main-content garden-main">
        <header className="topbar garden-context-bar">
          <SidebarToggle />
          <span className="topbar-divider" aria-hidden="true" />
          <DashboardBreadcrumb />
          <DashboardSearch />
          <span aria-label="Ngôn ngữ: Tiếng Việt" className="topbar-language" role="img" title="Tiếng Việt">
            <Languages aria-hidden="true" size={21} />
          </span>
          <details className={styles.themeMenu}>
            <summary aria-label="Tùy chỉnh giao diện" title="Tùy chỉnh giao diện">
              <Settings aria-hidden="true" size={19} />
            </summary>
            <div className={styles.themePopover}><ThemePicker /></div>
          </details>
          <StockNotification role={profile.role} userId={user.id} />
        </header>
        <div className="page-content">{children}</div>
      </main>
    </div>
    </DashboardQueryProvider>
  )
}

function DashboardLoading() {
  return <PageLoader as="main" message="Đang mở không gian quản lý…" variant="fullscreen" />
}
