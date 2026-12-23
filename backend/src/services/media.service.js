import { prisma } from '../config/database.js'
import { mediaLimits } from '../config/mediaLimits.js'
import { AppError } from '../utils/AppError.js'
import {
  deleteCloudinaryAsset,
  deleteCloudinaryImage,
  getSignedMediaUrl,
  getSignedVideoPosterUrl,
  uploadImageBuffer,
  uploadPostMediaFile,
} from './cloudinary.service.js'

export function serializePostMedia(media) {
  const signedUrl = getSignedMediaUrl(media.publicId, media.type, media.deliveryType)
  const posterUrl = media.type === 'VIDEO' ? getSignedVideoPosterUrl(media.publicId, media.deliveryType) : null

  return {
    id: media.id,
    type: media.type,
    url: signedUrl || media.url,
    ...(posterUrl ? { posterUrl } : {}),
    contentType: media.contentType,
    sizeBytes: media.sizeBytes,
    displayOrder: media.displayOrder,
    width: media.width,
    height: media.height,
    durationSeconds: media.durationSeconds,
  }
}

export async function saveUserImage({ buffer, userId, contentType, sizeBytes }) {
  const cloudAsset = await uploadImageBuffer(buffer)

  try {
    return await prisma.media.create({
      data: {
        ownerId: userId,
        type: 'IMAGE',
        url: cloudAsset.url,
        publicId: cloudAsset.publicId,
        deliveryType: 'upload',
        contentType,
        sizeBytes,
      },
    })
  } catch {
    try {
      await deleteCloudinaryImage(cloudAsset.publicId)
    } catch {
      // Preserve the database error; the orphaned asset can be cleaned up separately.
    }
    throw new AppError('Image metadata could not be saved', 500)
  }
}

export async function saveUserPostMedia({
  filePath,
  userId,
  mediaType,
  contentType,
  sizeBytes,
  width = null,
  height = null,
  durationSeconds = null,
}) {
  const resourceType = mediaType === 'VIDEO' ? 'video' : 'image'
  const cloudAsset = await uploadPostMediaFile({
    filePath,
    resourceType,
    deliveryType: 'authenticated',
  })

  if (mediaType === 'VIDEO') {
    const resolvedDuration = cloudAsset.durationSeconds ?? durationSeconds
    const hasVideoStream = Boolean(cloudAsset.width && cloudAsset.height)
    const isValidDuration =
      typeof resolvedDuration === 'number' &&
      Number.isFinite(resolvedDuration) &&
      resolvedDuration > 0

    if (!isValidDuration || !hasVideoStream || cloudAsset.resourceType !== 'video') {
      await deleteCloudinaryAsset(cloudAsset.publicId, {
        type: 'VIDEO',
        deliveryType: cloudAsset.deliveryType,
      }).catch(() => {})
      throw new AppError(
        'The uploaded video is corrupted or missing playable stream metadata',
        415,
      )
    }

    if (resolvedDuration > mediaLimits.videoMaxDurationSeconds) {
      await deleteCloudinaryAsset(cloudAsset.publicId, {
        type: 'VIDEO',
        deliveryType: cloudAsset.deliveryType,
      }).catch(() => {})
      throw new AppError(
        `Videos must be ${mediaLimits.videoMaxDurationSeconds} seconds or shorter`,
        400,
      )
    }
  }

  try {
    const record = await prisma.media.create({
      data: {
        ownerId: userId,
        type: mediaType,
        url: cloudAsset.url,
        publicId: cloudAsset.publicId,
        deliveryType: cloudAsset.deliveryType || 'authenticated',
        contentType,
        sizeBytes,
        width: cloudAsset.width ?? width,
        height: cloudAsset.height ?? height,
        durationSeconds: cloudAsset.durationSeconds ?? durationSeconds,
      },
    })
    return serializePostMedia(record)
  } catch (error) {
    try {
      await deleteCloudinaryAsset(cloudAsset.publicId, {
        type: mediaType,
        deliveryType: cloudAsset.deliveryType,
      })
    } catch {
      // Preserve database error; avoid corrupting response.
    }
    throw error instanceof AppError ? error : new AppError('Media metadata could not be saved', 500)
  }
}

export async function deleteUnattachedUserMedia({ mediaId, userId }) {
  const media = await prisma.media.findUnique({ where: { id: mediaId } })
  if (!media) {
    throw new AppError('Media attachment not found', 404)
  }
  if (media.ownerId !== userId) {
    throw new AppError('You do not have permission to remove this media', 403)
  }
  if (media.postId) {
    throw new AppError('Published post media can only be removed by deleting the post', 409)
  }

  await prisma.media.delete({ where: { id: media.id } })

  if (media.publicId) {
    try {
      await deleteCloudinaryAsset(media.publicId, {
        type: media.type,
        deliveryType: media.deliveryType || 'upload',
      })
    } catch (error) {
      console.warn('Cloudinary cleanup warning after unattached media delete:', {
        mediaId: media.id,
        code: error?.code ?? null,
        httpCode: error?.http_code ?? null,
      })
    }
  }

  return true
}

export async function cleanupCloudinaryAssetsSafely(assets) {
  for (const asset of assets) {
    if (!asset?.publicId) continue
    try {
      const stillReferenced = await prisma.media.count({
        where: { publicId: asset.publicId, postId: { not: null } },
      })
      if (stillReferenced > 0) continue
      await deleteCloudinaryAsset(asset.publicId, {
        type: asset.type,
        deliveryType: asset.deliveryType || 'upload',
      })
    } catch (error) {
      console.warn('Cloudinary cleanup warning after post deletion:', {
        publicId: asset.publicId,
        code: error?.code ?? null,
        httpCode: error?.http_code ?? null,
      })
    }
  }
}
