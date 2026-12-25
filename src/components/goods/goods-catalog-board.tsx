'use client'

import { useMemo, useState } from 'react'
import { AlertTriangle, Boxes, Eye, ImagePlus, MoreVertical, PackagePlus, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { GoodsCardArtwork } from '@/components/goods/goods-card-artwork'
import type { MaterialRow, UUID } from '@/lib/domain/catalog-contract'
import { formatCurrency, formatQuantity } from '@/lib/domain/format'

export type MaterialFilterTab = 'all' | 'recipe' | 'flexible' | 'low'
export type MaterialSortKey = 'name' | 'low-first' | 'cost-desc'

export function GoodsCatalogBoard({
  materials,
  imageUrlsByPath,
  isOwner,
  onOpenReceive,
  onOpenQuantity,
  onOpenDetail,
  onOpenEdit,
  onOpenImages,
  onOpenArchive,
}: {
  materials: MaterialRow[]
  imageUrlsByPath: Record<string, string>
  isOwner: boolean
  onOpenReceive: (materialId?: UUID) => void
  onOpenQuantity: (materialId: UUID) => void
  onOpenDetail: (materialId: UUID) => void
  onOpenEdit: (materialId: UUID) => void
  onOpenImages: (materialId: UUID) => void
  onOpenArchive: (materialId: UUID) => void
}) {
  const [filter, setFilter] = useState<MaterialFilterTab>('all')
  const [query, setQuery] = useState('')
  const [sortBy, setSortBy] = useState<MaterialSortKey>('name')

  const activeMaterials = useMemo(() => materials.filter((item) => item.is_active), [materials])

  const counts = useMemo(
    () => ({
      all: activeMaterials.length,
      recipe: activeMaterials.filter((item) => item.usage_mode === 'recipe').length,
      flexible: activeMaterials.filter((item) => item.usage_mode === 'flexible').length,
      low: activeMaterials.filter((item) => item.quantity <= item.low_stock_threshold).length,
      zero: activeMaterials.filter((item) => item.quantity === 0).length,
    }),
    [activeMaterials],
  )

  const lowMaterials = useMemo(
    () => activeMaterials.filter((item) => item.quantity <= item.low_stock_threshold),
    [activeMaterials],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = activeMaterials.filter((item) => {
      if (filter === 'recipe' && item.usage_mode !== 'recipe') return false
      if (filter === 'flexible' && item.usage_mode !== 'flexible') return false
      if (filter === 'low' && item.quantity > item.low_stock_threshold) return false
      if (!q) return true
      return `${item.name} ${item.sku ?? ''}`.toLowerCase().includes(q)
    })

    if (sortBy === 'low-first') {
      return [...list].sort((a, b) => {
        const ra = a.low_stock_threshold > 0 ? a.quantity / a.low_stock_threshold : a.quantity
        const rb = b.low_stock_threshold > 0 ? b.quantity / b.low_stock_threshold : b.quantity
        if (ra !== rb) return ra - rb
        return a.name.localeCompare(b.name, 'vi')
      })
    }
    if (sortBy === 'cost-desc') {
      return [...list].sort((a, b) => {
        if (b.cost_per_unit !== a.cost_per_unit) return b.cost_per_unit - a.cost_per_unit
        return a.name.localeCompare(b.name, 'vi')
      })
    }
    return [...list].sort((a, b) => a.name.localeCompare(b.name, 'vi'))
  }, [activeMaterials, filter, query, sortBy])

  return (
    <div className="grid gap-4">
      <section aria-label="Tổng hợp hàng hóa đang theo dõi" className="grid gap-3 md:grid-cols-3">
        <article className="wb-panel p-4 grid gap-1">
          <span className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
            Hàng hóa đang theo dõi
          </span>
          <strong className="text-2xl font-bold mono-num">{counts.all} mặt hàng</strong>
          <small className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
            {counts.recipe} nguyên liệu làm sản phẩm · {counts.flexible} phụ kiện, vật tư dùng thêm
          </small>
        </article>

        <article className="wb-panel p-4 grid gap-1">
          <span className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
            Cần nhập bổ sung
          </span>
          <strong className="text-2xl font-bold mono-num">{lowMaterials.length} mặt hàng</strong>
          <small className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
            {lowMaterials.length
              ? `${lowMaterials[0].name} (${formatQuantity(lowMaterials[0].quantity)} / ${formatQuantity(lowMaterials[0].low_stock_threshold)} ${lowMaterials[0].unit})`
              : 'Tất cả hàng hóa đều đạt ngưỡng tối thiểu'}
          </small>
        </article>

        <article className="wb-panel p-4 grid gap-1">
          <span className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
            Hàng hóa tồn bằng 0
          </span>
          <strong className="text-2xl font-bold mono-num">{counts.zero} mặt hàng</strong>
          <small className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
            Hiển thị đầy đủ cả mặt hàng chưa từng nhập kho
          </small>
        </article>
      </section>

      <section className="wb-panel p-3 flex items-center justify-between gap-2.5 flex-wrap">
        <div aria-label="Lọc hàng hóa" className="flex items-center gap-1 flex-wrap" role="tablist">
          {(
            [
              ['all', 'Tất cả', counts.all],
              ['recipe', 'Nguyên liệu làm sản phẩm', counts.recipe],
              ['flexible', 'Phụ kiện, vật tư dùng thêm', counts.flexible],
              ['low', 'Sắp hết', counts.low],
            ] as const
          ).map(([key, label, count]) => (
            <button
              aria-selected={filter === key}
              className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors"
              key={key}
              onClick={() => setFilter(key)}
              role="tab"
              style={{
                background: filter === key ? 'var(--surface-material)' : 'transparent',
                borderColor: filter === key ? 'var(--border-material)' : 'transparent',
                color: filter === key ? 'var(--ink-material)' : 'var(--theme-foreground-muted)',
              }}
              type="button"
            >
              {label} <span className="mono-num">({count})</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap w-full sm:w-auto sm:ml-auto min-w-0">
          <label
            className="flex items-center gap-2 px-3 h-9 rounded-lg border bg-white flex-1 min-w-0 sm:flex-none"
            style={{ borderColor: 'var(--theme-border)' }}
          >
            <Search aria-hidden="true" size={14} />
            <input
              aria-label="Tìm tên hoặc mã SKU"
              className="bg-transparent border-0 outline-none text-xs flex-1 min-w-0 sm:w-44"
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên hoặc mã SKU…"
              type="search"
              value={query}
            />
          </label>
          <Select onValueChange={(v) => setSortBy(v as MaterialSortKey)} value={sortBy}>
            <SelectTrigger aria-label="Sắp xếp hàng hóa" className="w-full sm:w-44 bg-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="name">Tên A–Z</SelectItem>
              <SelectItem value="low-first">Ưu tiên sắp hết</SelectItem>
              <SelectItem value="cost-desc">Giá vốn cao → thấp</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </section>

      {filtered.length ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((item) => {
            const low = item.quantity <= item.low_stock_threshold
            const firstPath = item.image_paths[0]
            const imageUrl = firstPath ? imageUrlsByPath[firstPath] : undefined
            const denom = Math.max(item.low_stock_threshold * 3, item.quantity, 1)
            const meterPct = item.quantity === 0 ? 4 : Math.min(96, Math.max(12, Math.round((item.quantity / denom) * 100)))

            return (
              <article className="wb-panel flex flex-col overflow-hidden" key={item.id}>
                <div className="relative aspect-[16/10] border-b overflow-hidden" style={{ borderColor: 'var(--theme-border)', background: 'var(--theme-surface-muted)' }}>
                  {imageUrl ? (
                    <img alt={item.name} className="w-full h-full object-cover block" src={imageUrl} />
                  ) : (
                    <GoodsCardArtwork
                      category={item.category}
                      group={item.usage_mode === 'flexible' ? 'supply' : 'flower'}
                      name={item.name}
                    />
                  )}
                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 flex-wrap">
                    <span className="wb-kind-badge wb-kind-material">
                      {item.usage_mode === 'recipe' ? 'Nguyên liệu làm sản phẩm' : 'Phụ kiện, vật tư dùng thêm'}
                    </span>
                    {item.is_packaging ? <span className="wb-kind-badge wb-kind-material">Vật liệu đóng gói</span> : null}
                    {low ? (
                      <span className="wb-kind-badge wb-kind-warning">
                        <AlertTriangle aria-hidden="true" size={11} /> {item.quantity === 0 ? 'Hết hàng' : 'Sắp hết'}
                      </span>
                    ) : null}
                  </div>
                  <div className="absolute top-2.5 right-2.5">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          aria-label={`Thao tác cho ${item.name}`}
                          className="grid place-items-center w-7 h-7 rounded-lg border bg-white/95 cursor-pointer"
                          style={{ borderColor: 'var(--theme-border)' }}
                          type="button"
                        >
                          <MoreVertical aria-hidden="true" size={14} />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => onOpenReceive(item.id)}>
                          <Plus aria-hidden="true" size={14} /> Nhập thêm
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => onOpenDetail(item.id)}>
                          <Eye aria-hidden="true" size={14} /> Chi tiết &amp; lịch sử
                        </DropdownMenuItem>
                        {item.usage_mode === 'flexible' && item.quantity > 0 ? (
                          <DropdownMenuItem onSelect={() => onOpenQuantity(item.id)}>
                            Cập nhật tồn
                          </DropdownMenuItem>
                        ) : null}
                        <DropdownMenuItem onSelect={() => onOpenImages(item.id)}>
                          <ImagePlus aria-hidden="true" size={14} /> Quản lý ảnh
                        </DropdownMenuItem>
                        {isOwner ? (
                          <>
                            <DropdownMenuItem onSelect={() => onOpenEdit(item.id)}>
                              <Pencil aria-hidden="true" size={14} /> Sửa hàng hóa
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onSelect={() => onOpenArchive(item.id)} variant="destructive">
                              <Trash2 aria-hidden="true" size={14} /> Ẩn mặt hàng
                            </DropdownMenuItem>
                          </>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>

                <div className="p-3.5 flex-1 flex flex-col gap-2.5">
                  <div className="grid gap-0.5 min-w-0">
                    <h2 className="text-base font-bold m-0 truncate">{item.name}</h2>
                    <span className="text-xs mono-num truncate" style={{ color: 'var(--theme-foreground-muted)' }}>
                      {item.sku ? `${item.sku} · ` : ''}
                      {item.category}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl" style={{ background: 'var(--theme-surface-muted)' }}>
                    <div>
                      <span className="block text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                        Tồn hiện tại
                      </span>
                      <strong className="text-lg font-bold mono-num">
                        {formatQuantity(item.quantity)} {item.unit}
                      </strong>
                      <span className="block text-xs mono-num" style={{ color: 'var(--theme-foreground-muted)' }}>
                        Ngưỡng {formatQuantity(item.low_stock_threshold)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                        Giá vốn BQ
                      </span>
                      <strong className="text-base font-bold mono-num">{formatCurrency(item.cost_per_unit)}</strong>
                      <span className="block text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                        /{item.unit}
                      </span>
                    </div>
                  </div>

                  <div aria-hidden="true" className="w-full h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--theme-border)' }}>
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${meterPct}%`,
                        background: low ? '#C58A43' : 'var(--theme-success)',
                      }}
                    />
                  </div>

                  <div className="flex items-center gap-2 mt-auto pt-2 border-t" style={{ borderColor: 'var(--theme-border)' }}>
                    {item.usage_mode === 'flexible' && item.quantity > 0 ? (
                      <Button className="flex-1" onClick={() => onOpenQuantity(item.id)} size="sm" type="button" variant="sage-soft">
                        Cập nhật tồn
                      </Button>
                    ) : (
                      <Button className="flex-1" onClick={() => onOpenReceive(item.id)} size="sm" type="button" variant="sage-soft">
                        <Plus aria-hidden="true" size={14} /> Nhập thêm
                      </Button>
                    )}
                    <Button
                      aria-label={`Xem chi tiết ${item.name}`}
                      onClick={() => onOpenDetail(item.id)}
                      size="sm"
                      type="button"
                      variant="secondary"
                    >
                      <Eye aria-hidden="true" size={14} /> Chi tiết
                    </Button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <div className="wb-panel p-10 text-center grid gap-3 justify-items-center">
          <Boxes aria-hidden="true" size={28} />
          <strong>
            {activeMaterials.length ? 'Không tìm thấy hàng hóa khớp điều kiện' : 'Chưa có hàng hóa nào trong danh mục'}
          </strong>
          <p className="text-sm m-0 max-w-md" style={{ color: 'var(--theme-foreground-muted)' }}>
            {activeMaterials.length
              ? 'Thử đổi bộ lọc hoặc từ khóa tìm kiếm theo tên / mã SKU.'
              : 'Lập phiếu nhập đầu tiên để tạo hàng hóa mới và ghi nhận tồn kho.'}
          </p>
          {!activeMaterials.length ? (
            <Button onClick={() => onOpenReceive()} type="button">
              <PackagePlus aria-hidden="true" size={16} /> Tạo phiếu nhập đầu tiên
            </Button>
          ) : null}
        </div>
      )}
    </div>
  )
}
