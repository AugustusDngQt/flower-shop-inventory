'use client'

import { useEffect, useRef, useState } from 'react'
import { ImagePlus, LoaderCircle, X } from 'lucide-react'
import {
  isR2MediaImageKey,
  MEDIA_IMAGE_MAX_BYTES,
  MEDIA_IMAGE_MAX_COUNT,
  type MediaImageEntity,
} from '@/lib/domain/media-images'

export type CatalogMediaPhoto = { path: string; url: string }
type UploadResponse = { imageKey: string; uploadUrl: string; imageUrl: string }

export type MediaFilesUploader = (
  entity: MediaImageEntity,
  files: File[],
) => Promise<CatalogMediaPhoto[]>

/**
 * Prop-injected image attachment control with zero direct server-action imports.
 * Preserves uploaded keys across recoverable validation/submission errors.
 */
export function CatalogImageField({
  name = 'image_paths',
  entity,
  required = false,
  initialPaths = [],
  initialUrls = {},
  photos: controlledPhotos,
  onPhotosChange,
  onUploadingChange,
  onDiscardMediaImage,
  onUploadMediaFiles,
}: {
  name?: string
  entity: MediaImageEntity
  required?: boolean
  initialPaths?: string[]
  initialUrls?: Record<string, string>
  photos?: CatalogMediaPhoto[]
  onPhotosChange?: (photos: CatalogMediaPhoto[]) => void
  onUploadingChange?: (uploading: boolean) => void
  onDiscardMediaImage?: (imageKey: string) => Promise<boolean>
  onUploadMediaFiles?: MediaFilesUploader
}) {
  const [internalPhotos, setInternalPhotos] = useState<CatalogMediaPhoto[]>(() =>
    initialPaths.map((path) => ({ path, url: initialUrls[path] ?? '' })),
  )
  const photos = controlledPhotos ?? internalPhotos
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    onUploadingChange?.(uploading)
  }, [onUploadingChange, uploading])

  function commitPhotos(updater: (current: CatalogMediaPhoto[]) => CatalogMediaPhoto[]) {
    if (onPhotosChange) {
      onPhotosChange(updater(photos))
    } else {
      setInternalPhotos(updater)
    }
  }

  async function defaultUpload(selected: File[]): Promise<CatalogMediaPhoto[]> {
    const uploaded: CatalogMediaPhoto[] = []
    try {
      for (const file of selected) {
        const presignResponse = await fetch('/api/media/upload-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ entity, contentType: file.type, size: file.size }),
        })
        const presign = (await presignResponse.json()) as UploadResponse | { error?: string }
        if (!presignResponse.ok || !('uploadUrl' in presign)) {
          throw new Error('error' in presign ? presign.error : 'Upload URL rejected')
        }

        const uploadResponse = await fetch(presign.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': file.type },
          body: file,
        })
        if (!uploadResponse.ok) throw new Error('R2 upload failed.')
        uploaded.push({ path: presign.imageKey, url: presign.imageUrl })
      }
      return uploaded
    } catch (uploadError) {
      if (onDiscardMediaImage) {
        await Promise.all(uploaded.map((photo) => onDiscardMediaImage(photo.path)))
      }
      throw uploadError
    }
  }

  async function addFiles(files: FileList | null) {
    if (!files?.length) return
    const selected = Array.from(files)
    if (photos.length + selected.length > MEDIA_IMAGE_MAX_COUNT) {
      setError(`Mỗi mục lưu tối đa ${MEDIA_IMAGE_MAX_COUNT} ảnh.`)
      if (inputRef.current) inputRef.current.value = ''
      return
    }
    const invalid = selected.find(
      (file) => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > MEDIA_IMAGE_MAX_BYTES,
    )
    if (invalid) {
      setError('Chọn ảnh JPG, PNG hoặc WebP, mỗi ảnh tối đa 10 MiB.')
      if (inputRef.current) inputRef.current.value = ''
      return
    }

    setError('')
    setUploading(true)
    try {
      const uploaded = onUploadMediaFiles
        ? await onUploadMediaFiles(entity, selected)
        : await defaultUpload(selected)
      commitPhotos((current) => [...current, ...uploaded])
    } catch {
      setError('Không tải được ảnh lên Cloudflare R2. Kiểm tra kết nối và cấu hình R2 CORS.')
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  async function removePhoto(path: string) {
    commitPhotos((current) => current.filter((item) => item.path !== path))
    if (onDiscardMediaImage && isR2MediaImageKey(path)) {
      await onDiscardMediaImage(path)
    }
  }

  const label = entity === 'receipts' ? 'Ảnh phiếu nhập' : 'Ảnh mặt hàng'

  return (
    <section className="multi-photo-field" aria-label={required ? `${label}, bắt buộc` : `${label}, tùy chọn`}>
      <div className="photo-field-heading">
        <div>
          <strong>
            {label}{' '}
            {required ? <span className="photo-required">*</span> : <span className="photo-optional">· Tùy chọn</span>}
          </strong>
          <small>
            {entity === 'receipts'
              ? 'Ảnh hóa đơn, kiện hàng hoặc tình trạng giao nhận'
              : 'Thêm ảnh để dễ nhận diện khi thao tác tại quầy'}
          </small>
        </div>
        <span className="photo-count">{photos.length ? `${photos.length} ảnh` : 'Chưa có ảnh'}</span>
      </div>
      <input name={name} type="hidden" value={JSON.stringify(photos.map(({ path }) => path))} />
      <div className="photo-field-body">
        {!photos.length ? (
          <div className="photo-empty">
            <span className="photo-empty-icon">
              <ImagePlus aria-hidden="true" size={17} />
            </span>
            <span className="photo-empty-copy">
              <b>{uploading ? 'Đang tải ảnh…' : 'Thêm ảnh đính kèm'}</b>
              <small>Chọn nhiều ảnh cùng lúc</small>
            </span>
          </div>
        ) : null}
        {photos.map((photo) => (
          <div className="photo-thumb" key={photo.path}>
            {photo.url ? <img alt="" src={photo.url} /> : <ImagePlus aria-hidden="true" size={20} />}
            <button aria-label="Bỏ ảnh" onClick={() => void removePhoto(photo.path)} type="button">
              <X aria-hidden="true" size={13} />
            </button>
          </div>
        ))}
        <label className="photo-add-tile">
          {uploading ? <LoaderCircle aria-hidden="true" className="spin" size={17} /> : <ImagePlus aria-hidden="true" size={17} />}
          <b>{uploading ? 'Đang tải' : 'Thêm ảnh'}</b>
          <input
            accept="image/jpeg,image/png,image/webp"
            disabled={uploading}
            multiple
            onChange={(event) => void addFiles(event.target.files)}
            ref={inputRef}
            type="file"
          />
        </label>
      </div>
      {error ? (
        <p className="photo-field-error" role="alert">
          {error}
        </p>
      ) : (
        <p className="photo-field-help">
          {required ? 'Cần ít nhất một ảnh để lưu.' : 'Không bắt buộc có ảnh để lưu.'} Tối đa {MEDIA_IMAGE_MAX_COUNT} ảnh, 10 MiB mỗi ảnh.
        </p>
      )}
    </section>
  )
}
