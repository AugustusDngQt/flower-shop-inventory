'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, BookOpen, CirclePlus, Pencil, ShieldAlert } from 'lucide-react'
import { PageSheet } from '@/components/dashboard/page-sheet'
import { PageTitle } from '@/components/dashboard/page-title'
import { RecipeEditorForm } from '@/components/production/recipe-editor-form'
import { Button } from '@/components/ui/button'
import { clearModalQueryParams } from '@/lib/client/modal-query'
import type { CatalogActions, CatalogRole, MaterialRow, ProductRow, RecipesResult, UUID } from '@/lib/domain/catalog-contract'
import { formatQuantity } from '@/lib/domain/format'

type RecipeModal = 'create' | 'edit' | null

function parseModal(value?: string): RecipeModal {
  return value === 'create' || value === 'edit' ? value : null
}

export function RecipesCatalogWorkspace({
  recipesResult,
  products,
  materials,
  role,
  hasError = false,
  initialModal,
  initialProductId,
  saveProductRecipeAction,
  disableRouterRefresh = false,
}: {
  recipesResult: RecipesResult
  products: ProductRow[]
  materials: MaterialRow[]
  role: CatalogRole
  hasError?: boolean
  initialModal?: string
  initialProductId?: string
  saveProductRecipeAction: CatalogActions['saveProductRecipe']
  disableRouterRefresh?: boolean
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [modal, setModal] = useState<RecipeModal>(() => parseModal(initialModal))
  const [sessionNonce, setSessionNonce] = useState(0)
  const [activeProductId, setActiveProductId] = useState<UUID | undefined>(initialProductId)
  const [statusBanner, setStatusBanner] = useState<string | null>(null)
  const urlSearch = searchParams.toString()
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch)

  if (prevUrlSearch !== urlSearch) {
    setPrevUrlSearch(urlSearch)
    const nextModal = parseModal(searchParams.get('modal') ?? undefined)
    if (nextModal) {
      setActiveProductId(searchParams.get('product') ?? undefined)
      setSessionNonce((n) => n + 1)
      setModal(nextModal)
    } else {
      setModal(null)
    }
  }

  if (role !== 'owner') {
    return (
      <div className="wb-panel p-6 grid gap-3 max-w-xl">
        <div className="wb-alert wb-alert-error" role="alert">
          <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <ShieldAlert aria-hidden="true" size={16} />
            <span>Chỉ chủ tiệm mới có quyền xem và chỉnh sửa Công thức nguyên liệu sản phẩm.</span>
          </span>
        </div>
        <div>
          <Button asChild variant="outline">
            <Link href="/production">
              <ArrowLeft aria-hidden="true" size={15} /> Quay lại Làm sản phẩm
            </Link>
          </Button>
        </div>
      </div>
    )
  }

  function openModal(nextModal: Exclude<RecipeModal, null>, productId?: UUID) {
    setActiveProductId(productId)
    setSessionNonce((n) => n + 1)
    setModal(nextModal)
  }

  function closeModal() {
    clearModalQueryParams()
    setModal(null)
    setActiveProductId(undefined)
  }

  const selectedRecipe = activeProductId
    ? recipesResult.recipes.find((r) => r.output_product_id === activeProductId)
    : undefined

  return (
    <div className="grid gap-4">
      <PageTitle
        action={(
          <div className="wb-head-actions">
            <Button asChild variant="outline">
              <Link href="/production">
                <ArrowLeft aria-hidden="true" size={15} /> Quay lại sản phẩm
              </Link>
            </Button>
            <Button onClick={() => openModal('create')} type="button">
              <CirclePlus aria-hidden="true" size={16} /> Tạo công thức
            </Button>
          </div>
        )}
        description="Thiết lập nguyên liệu cần dùng cho sản phẩm. Công thức chỉ chấp nhận nguyên liệu làm sản phẩm làm đầu vào."
        eyebrow="CHỦ TIỆM · ĐỊNH MỨC LÀM HÀNG"
        title="Công thức sản phẩm"
      />

      {statusBanner ? (
        <div className="wb-alert wb-alert-success" role="status">
          <span>{statusBanner}</span>
        </div>
      ) : null}

      {hasError ? (
        <div className="wb-alert wb-alert-error" role="alert">
          <span>Không tải được danh sách công thức.</span>
        </div>
      ) : null}

      <section className="wb-panel p-4 grid gap-3">
        <div className="flex items-center justify-between gap-2 pb-2 border-b" style={{ borderColor: 'var(--theme-border)' }}>
          <div className="text-sm">
            <strong>{recipesResult.recipeCount} công thức</strong>{' '}
            <span style={{ color: 'var(--theme-foreground-muted)' }}>· Đang áp dụng khi chưa có lịch sử làm gần nhất</span>
          </div>
          <BookOpen aria-hidden="true" size={18} style={{ color: 'var(--theme-foreground-muted)' }} />
        </div>

        {recipesResult.recipes.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {recipesResult.recipes.map((recipe) => (
              <article
                className="p-4 rounded-xl border grid gap-2.5"
                key={recipe.output_product_id}
                style={{ borderColor: 'var(--theme-border)', background: 'var(--theme-surface-muted)' }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <strong className="text-base block">{recipe.output_product_name}</strong>
                    <span className="text-xs mono-num" style={{ color: 'var(--theme-foreground-muted)' }}>
                      Công thức lưu cho {formatQuantity(recipe.output_quantity)} {recipe.output_unit}
                    </span>
                  </div>
                  <Button
                    onClick={() => openModal('edit', recipe.output_product_id)}
                    size="sm"
                    type="button"
                    variant="info"
                  >
                    <Pencil aria-hidden="true" size={13} /> Sửa công thức
                  </Button>
                </div>

                <ul className="grid gap-1 m-0 pl-4 text-sm">
                  {recipe.inputs.map((line, index) => (
                    <li key={`${recipe.output_product_id}-${line.material_id ?? index}`}>
                      {line.name}:{' '}
                      <strong className="mono-num">
                        {formatQuantity(line.quantity_per_output)} {line.unit}
                      </strong>{' '}
                      <span className="text-xs" style={{ color: 'var(--theme-foreground-muted)' }}>
                        / 1 {recipe.output_unit}
                      </span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        ) : (
          <p className="text-sm m-0 py-6 text-center" style={{ color: 'var(--theme-foreground-muted)' }}>
            Chưa có công thức nào. Tạo công thức để gợi ý nguyên liệu khi làm sản phẩm lần đầu.
          </p>
        )}
      </section>

      <PageSheet
        className="wb-sheet"
        closeHref="/production/recipes"
        description="Chọn sản phẩm đầu ra và lượng nguyên liệu cho cả mẻ."
        eyebrow="CHỦ TIỆM · CÔNG THỨC"
        onClose={closeModal}
        open={modal === 'create' || (modal === 'edit' && Boolean(selectedRecipe || activeProductId))}
        title={selectedRecipe ? 'Sửa công thức' : 'Tạo công thức'}
      >
        <RecipeEditorForm
          initialOutputId={activeProductId}
          initialRecipe={selectedRecipe}
          key={`recipe-${sessionNonce}-${selectedRecipe?.output_product_id ?? activeProductId ?? 'new'}`}
          materials={materials}
          onCancel={closeModal}
          onSuccess={() => {
            closeModal()
            setStatusBanner('Đã lưu công thức nguyên liệu.')
            if (!disableRouterRefresh) router.refresh()
          }}
          products={products}
          saveProductRecipeAction={saveProductRecipeAction}
        />
      </PageSheet>
    </div>
  )
}
