import 'server-only'

import { randomUUID } from 'node:crypto'
import {
  DeleteObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import {
  isMediaImageContentType,
  isMediaImageEntity,
  isR2MediaImageKey,
  MEDIA_IMAGE_EXTENSIONS,
  MEDIA_IMAGE_MAX_BYTES,
  type MediaImageContentType,
  type MediaImageEntity,
} from '@/lib/domain/media-images'

const IMAGE_UPLOAD_EXPIRY_SECONDS = 300

let cachedClient: S3Client | null = null

function getR2Config() {
  const accountId = process.env.R2_ACCOUNT_ID
  const bucketName = process.env.R2_BUCKET_NAME
  const accessKeyId = process.env.R2_ACCESS_KEY_ID
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY

  if (!accountId || !bucketName || !accessKeyId || !secretAccessKey) {
    throw new Error('Cloudflare R2 is not configured.')
  }

  return { accountId, bucketName, accessKeyId, secretAccessKey }
}

function getR2Client() {
  if (cachedClient) return { client: cachedClient, bucketName: getR2Config().bucketName }

  const { accountId, bucketName, accessKeyId, secretAccessKey } = getR2Config()
  cachedClient = new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
    requestChecksumCalculation: 'WHEN_REQUIRED',
  })
  return { client: cachedClient, bucketName }
}

export async function createMediaImageUpload(
  entity: MediaImageEntity,
  contentType: MediaImageContentType,
) {
  if (!isMediaImageEntity(entity) || !isMediaImageContentType(contentType)) {
    throw new Error('Invalid media image upload request.')
  }

  const { client, bucketName } = getR2Client()
  const imageKey = `${entity}/${randomUUID()}.${MEDIA_IMAGE_EXTENSIONS[contentType]}`
  const uploadUrl = await getSignedUrl(
    client,
    new PutObjectCommand({ Bucket: bucketName, Key: imageKey, ContentType: contentType }),
    { expiresIn: IMAGE_UPLOAD_EXPIRY_SECONDS },
  )
  const imageUrl = createMediaImagePublicUrl(imageKey)

  return { imageKey, uploadUrl, imageUrl, expiresIn: IMAGE_UPLOAD_EXPIRY_SECONDS }
}

export function createMediaImagePublicUrl(imageKey: string) {
  if (!isR2MediaImageKey(imageKey)) throw new Error('Invalid R2 image key.')
  const configuredBaseUrl = process.env.R2_PUBLIC_BASE_URL
  if (!configuredBaseUrl) throw new Error('Cloudflare R2 public image URL is not configured.')

  let baseUrl: URL
  try {
    baseUrl = new URL(configuredBaseUrl)
  } catch {
    throw new Error('Cloudflare R2 public image URL must be absolute.')
  }
  if (baseUrl.protocol !== 'https:' || baseUrl.username || baseUrl.password || baseUrl.search || baseUrl.hash) {
    throw new Error('Cloudflare R2 public image URL must use HTTPS and cannot include credentials, a query, or a fragment.')
  }

  const basePath = baseUrl.pathname.replace(/\/+$/, '')
  const encodedKey = imageKey.split('/').map(encodeURIComponent).join('/')
  return `${baseUrl.origin}${basePath}/${encodedKey}`
}

export async function verifyR2MediaImage(imageKey: string) {
  if (!isR2MediaImageKey(imageKey)) throw new Error('Invalid R2 image key.')
  const { client, bucketName } = getR2Client()
  const head = await client.send(new HeadObjectCommand({ Bucket: bucketName, Key: imageKey }))
  const extension = imageKey.slice(imageKey.lastIndexOf('.') + 1).toLowerCase()
  const allowedContentType = Object.entries(MEDIA_IMAGE_EXTENSIONS).some(([contentType, ext]) => (
    ext === extension && head.ContentType === contentType
  ))

  if (!head.ContentLength || head.ContentLength > MEDIA_IMAGE_MAX_BYTES || !allowedContentType) {
    throw new Error('Uploaded image did not pass validation.')
  }
}

export async function deleteR2MediaImage(imageKey: string) {
  if (!isR2MediaImageKey(imageKey)) throw new Error('Invalid R2 image key.')
  const { client, bucketName } = getR2Client()
  await client.send(new DeleteObjectCommand({ Bucket: bucketName, Key: imageKey }))
}
