'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  Archive,
  Bell,
  Boxes,
  ChevronRight,
  ClipboardList,
  Flower2,
  History,
  LayoutDashboard,
  PackagePlus,
  PanelLeft,
  RotateCcw,
  Scissors,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  UserRound,
} from 'lucide-react'
import { ThemePicker } from '@/components/theme/theme-picker'
import { Button } from '@/components/ui/button'
import { PageLoader } from '@/components/ui/page-loader'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { CatalogFixtureName } from '@/lib/domain/catalog-contract'
import { usePreviewStore } from '@preview/lib/preview-role-context'

type NavItem = {
  href: string
  label: string
  icon: typeof LayoutDashboard
  ownerOnly?: boolean
  badge?: number
}

const routeTitles: Record<string, { section: string; title: string }> = {
  '/': { section: 'Vận hành', title: 'Tổng quan' },
  '/goods': { section: 'Danh mục & Kho', title: 'Hàng hóa' },
  '/receipts': { section: 'Hằng ngày', title: 'Nhập hàng' },
  '/production': { section: 'Hằng ngày', title: 'Làm sản phẩm' },
  '/production/recipes': { section: 'Danh mục & Kho', title: 'Công thức' },
  '/sales': { section: 'Hằng ngày', title: 'Bán hàng' },
  '/inventory': { section: 'Danh mục & Kho', title: 'Danh mục & tồn kho' },
  '/inventory/history': { section: 'Danh mục & Kho', title: 'Lịch sử kho' },
}

export function PreviewShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const {
    caseName,
    availableCases,
    selectCase,
    resetCase,
    role,
    setRole,
    isLoadingPreview,
    setIsLoadingPreview,
    simulateTemporaryError,
    setSimulateTemporaryError,
    stockSummary,
  } = usePreviewStore()
  const [collapsed, setCollapsed] = useState(false)
  const [searchValue, setSearchValue] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const routeMeta =
    Object.entries(routeTitles)
      .filter(([path]) => path !== '/' && (pathname === path || pathname.startsWith(`${path}/`)))
      .sort((a, b) => b[0].length - a[0].length)[0]?.[1] ?? routeTitles['/']

  const groups: { heading: string; items: NavItem[] }[] = [
    {
      heading: 'Hằng ngày',
      items: [
        { href: '/', label: 'Tổng quan', icon: LayoutDashboard },
        { href: '/receipts', label: 'Nhập hàng', icon: PackagePlus },
        { href: '/production', label: 'Làm sản phẩm', icon: Scissors },
        { href: '/sales', label: 'Bán hàng', icon: ClipboardList },
      ],
    },
    {
      heading: 'Danh mục & Kho',
      items: [
        { href: '/goods', label: 'Hàng hóa', icon: Boxes },
        { href: '/inventory', label: 'Danh mục & tồn kho', icon: Archive, badge: stockSummary.lowStockCount },
        { href: '/inventory/history', label: 'Lịch sử kho', icon: History },
        { href: '/production/recipes', label: 'Công thức', icon: Sparkles, ownerOnly: true },
      ],
    },
  ]

  function handleSearch(event: FormEvent) {
    event.preventDefault()
    const trimmed = searchValue.trim()
    router.push(trimmed ? `/inventory?q=${encodeURIComponent(trimmed)}` : '/inventory')
  }

  return (
    <>
      <a className="skip-link" href="#main-content">
        Chuyển đến nội dung chính
      </a>
      <div className="wb-shell" data-collapsed={collapsed ? 'true' : 'false'}>
        <aside aria-label="Điều hướng xem thử" className="wb-rail">
          <Link className="wb-brand" href="/">
            <span className="wb-brand-mark" aria-hidden="true">
              <Flower2 size={20} />
            </span>
            <span className="wb-brand-copy">
              <strong>Lá &amp; Hoa</strong>
              <span>Xưởng hoa · Sổ kho</span>
            </span>
          </Link>

          <nav aria-label="Điều hướng chính" className="wb-nav">
            {groups.map((group) => {
              const visibleItems = group.items.filter((item) => !item.ownerOnly || role === 'owner')
              return (
                <div className="wb-nav-group" key={group.heading}>
                  <p className="wb-nav-heading">{group.heading}</p>
                  {visibleItems.map((item) => {
                    const Icon = item.icon
                    const isActive =
                      item.href === '/'
                        ? pathname === '/'
                        : pathname === item.href ||
                          (item.href !== '/inventory' && item.href !== '/production' && pathname.startsWith(`${item.href}/`))
                    return (
                      <Link
                        aria-current={isActive ? 'page' : undefined}
                        className="wb-nav-link"
                        href={item.href}
                        key={item.href}
                        title={item.label}
                      >
                        <Icon aria-hidden="true" size={18} />
                        <span>{item.label}</span>
                        {item.badge && item.badge > 0 ? <span className="wb-nav-badge">{item.badge}</span> : null}
                      </Link>
                    )
                  })}
                </div>
              )
            })}
          </nav>

        </aside>

        <div className="wb-main">
          <div aria-label="Bộ điều khiển fixture và vai trò" className="wb-preview-bar">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
              {role === 'owner' ? <ShieldCheck size={14} /> : <UserRound size={14} />}
              Vai trò &amp; Fixture
            </span>

            <div className="wb-role-pills" role="group" aria-label="Chọn vai trò">
              <button
                aria-pressed={role === 'owner'}
                className="wb-role-btn"
                onClick={() => setRole('owner')}
                type="button"
              >
                Chủ tiệm
              </button>
              <button
                aria-pressed={role === 'employee'}
                className="wb-role-btn"
                onClick={() => setRole('employee')}
                type="button"
              >
                Nhân viên
              </button>
            </div>

            <Select onValueChange={(v) => selectCase(v as CatalogFixtureName)} value={caseName}>
              <SelectTrigger aria-label="Chọn bộ dữ liệu fixture" className="w-44 h-8 text-xs bg-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {availableCases.map((name) => (
                  <SelectItem key={name} value={name}>
                    Fixture: {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <label className="flex items-center gap-1.5 text-xs cursor-pointer" style={{ color: 'var(--theme-foreground-muted)' }}>
              <input
                checked={simulateTemporaryError}
                onChange={(e) => setSimulateTemporaryError(e.target.checked)}
                type="checkbox"
              />
              <span>Giả lập lỗi TEMPORARY</span>
            </label>

            <label className="flex items-center gap-1.5 text-xs cursor-pointer" style={{ color: 'var(--theme-foreground-muted)' }}>
              <input
                checked={isLoadingPreview}
                onChange={(e) => setIsLoadingPreview(e.target.checked)}
                type="checkbox"
              />
              <span>Trạng thái đang tải (Loader)</span>
            </label>

            <button
              aria-label="Khôi phục dữ liệu mẫu"
              className="ml-auto inline-flex items-center gap-1 text-xs font-semibold cursor-pointer border-0 bg-transparent"
              onClick={resetCase}
              style={{ color: 'var(--theme-primary-link)' }}
              title="Đặt lại fixture hiện tại"
              type="button"
            >
              <RotateCcw size={12} /> Đặt lại
            </button>
          </div>

          <header className="wb-topbar">
            <button
              aria-expanded={!collapsed}
              aria-label={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
              className="wb-icon-btn"
              onClick={() => setCollapsed((prev) => !prev)}
              type="button"
            >
              <PanelLeft aria-hidden="true" size={18} />
            </button>

            <nav aria-label="Đường dẫn" className="wb-breadcrumb">
              <span>{routeMeta.section}</span>
              <ChevronRight aria-hidden="true" size={14} />
              <strong>{routeMeta.title}</strong>
            </nav>

            <span className="wb-preview-pill">Preview cô lập · {caseName}</span>

            <form className="wb-search" onSubmit={handleSearch} role="search">
              <Search aria-hidden="true" size={16} />
              <input
                aria-keyshortcuts="Meta+K Control+K"
                aria-label="Tìm kiếm trong kho"
                onChange={(event) => setSearchValue(event.target.value)}
                placeholder="Tìm tên hoặc SKU…"
                ref={searchInputRef}
                type="search"
                value={searchValue}
              />
              <kbd aria-hidden="true" className="wb-kbd">
                ⌘K
              </kbd>
            </form>

            <details className="wb-theme-details">
              <summary aria-label="Tùy chỉnh giao diện" className="wb-icon-btn" title="Tùy chỉnh giao diện">
                <Settings aria-hidden="true" size={18} />
              </summary>
              <div className="wb-theme-popover">
                <ThemePicker />
              </div>
            </details>

            <Button asChild size="sm" variant="outline">
              <Link aria-label={`Kho có ${stockSummary.lowStockCount} mặt hàng sắp hết`} href="/inventory?filter=low">
                <Bell aria-hidden="true" size={16} />
                <span className="mono-num">{stockSummary.lowStockCount}</span>
              </Link>
            </Button>
          </header>

          <main className="wb-content" id="main-content" tabIndex={-1}>
            {isLoadingPreview ? (
              <PageLoader message="Đang tải dữ liệu không gian kho…" variant="content" />
            ) : (
              children
            )}
          </main>
        </div>
      </div>
    </>
  )
}
