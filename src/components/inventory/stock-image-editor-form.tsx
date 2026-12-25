'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CatalogImageField, type CatalogMediaPhoto, type MediaFilesUploader } from '@/components/media/catalog-image-field'
import { formatCatalogError } from '@/lib/client/catalog-errors'
import type { CatalogActions, MutationResult, StockRow } from '@/lib/domain/catalog-contract'

type ImageSaveResult = MutationResult<null> | null

export function StockImageEditorForm({
  item,
  imageUrls = {},
  requireProductImages = true,
  saveProductImagesAction,
  onDiscardMediaImage,
  onUploadMediaFiles,
  onSuccess,
  onCancel,
}: {
  item: StockRow
  imageUrls?: Record<string, string>
  requireProductImages?: boolean
  saveProductImagesAction: CatalogActions['saveProductImages']
  onDiscardMediaImage?: (imageKey: string) => Promise<boolean>
  onUploadMediaFiles?: MediaFilesUploader
  onSuccess?: () => void
  onCancel?: () => void
}) {
  const required = item.kind === 'product' ? requireProductImages : false
  const [photos, setPhotos] = useState<CatalogMediaPhoto[]>(() =>
    item.image_paths.map((path) => ({ path, url: imageUrls[path] ?? '' })),
  )
  const [isUploading, setIsUploading] = useState(false)
  const handledRef = useRef(false)

  const [state, formAction, isPending] = useActionState<ImageSaveResult, FormData>(
    async (_prev, formData) => {
      if (required && !photos.length) {
        return {
          ok: false,
          code: 'IMAGE_INVALID',
          field: 'image_paths',
          message: 'Sản phẩm cần ít nhất 1 ảnh nhận diện.',
          retryable: false,
        }
      }
      return saveProductImagesAction(formData)
    },
    null,
  )

  useEffect(() => {
    if (state?.ok && !handledRef.current) {
      handledRef.current = true
      onSuccess?.()
    }
  }, [onSuccess, state])

  return (
    <form action={formAction} className="grid gap-4" noValidate>
      <input name="product_id" type="hidden" value={item.id} />

      {state && !state.ok ? (
        <div className="wb-alert wb-alert-error" role="alert">
          <span style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <AlertCircle aria-hidden="true" size={16} style={{ marginTop: 2, flexShrink: 0 }} />
            <span>{formatCatalogError(state)}</span>
          </span>
        </div>
      ) : null}

      <CatalogImageField
        entity="catalog"
        onDiscardMediaImage={onDiscardMediaImage}
        onPhotosChange={setPhotos}
        onUploadMediaFiles={onUploadMediaFiles}
        onUploadingChange={setIsUploading}
        photos={photos}
        required={required}
      />

      <div className="flex justify-end gap-2 pt-3 border-t" style={{ borderColor: 'var(--theme-border)' }}>
        {onCancel ? (
          <Button disabled={isPending} onClick={onCancel} type="button" variant="outline">
            Hủy
          </Button>
        ) : null}
        <Button disabled={isPending || isUploading} type="submit">
          {isPending ? 'Đang lưu ảnh…' : 'Lưu ảnh'}
        </Button>
      </div>
    </form>
  )
}
