import cloudinary, { isCloudinaryConfigured } from '../config/cloudinary.js'
import { AppError } from '../utils/AppError.js'

function requireCloudinary() {
  if (!isCloudinaryConfigured) {
    throw new AppError('Media storage is not configured', 503)
  }
}

export async function verifyCloudinaryConnection() {
  requireCloudinary()
  const result = await cloudinary.api.ping()
  if (result.status !== 'ok') {
    throw new AppError('Media storage is unavailable', 503)
  }
  return true
}

export function uploadImageBuffer(buffer, folder = 'college-alumni-platform/images') {
  requireCloudinary()

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: 'image',
        unique_filename: true,
        overwrite: false,
      },
      (error, result) => {
        if (error) return reject(error)
        if (!result?.secure_url || !result.public_id) {
          return reject(new AppError('Image storage returned an invalid response', 502))
        }
        resolve({ url: result.secure_url, publicId: result.public_id })
      },
    )

    stream.end(buffer)
  })
}

export async function uploadPostMediaFile({ filePath, resourceType, deliveryType = 'authenticated' }) {
  requireCloudinary()
  const folder =
    resourceType === 'video'
      ? 'college-alumni-platform/posts/videos'
      : 'college-alumni-platform/posts/images'

  let result
  try {
    result = await cloudinary.uploader.upload(filePath, {
      folder,
      resource_type: resourceType,
      type: deliveryType,
      unique_filename: true,
      overwrite: false,
      timeout: 120000,
    })
  } catch (error) {
    if (error instanceof AppError) throw error
    if (error?.http_code && error.http_code >= 400 && error.http_code < 500) {
      throw new AppError(
        resourceType === 'video'
          ? 'The uploaded video could not be decoded. Please upload a valid MP4 or WebM file.'
          : 'The uploaded image could not be processed. Please upload a valid JPG, PNG, or WebP file.',
        415,
      )
    }
    throw new AppError('Media upload failed. Please try again.', 502)
  }

  if (!result?.secure_url || !result.public_id) {
    throw new AppError('Media storage returned an invalid response', 502)
  }

  return {
    url: result.secure_url,
    publicId: result.public_id,
    deliveryType: result.type || deliveryType,
    resourceType: result.resource_type || resourceType,
    format: result.format || null,
    width: typeof result.width === 'number' ? result.width : null,
    height: typeof result.height === 'number' ? result.height : null,
    durationSeconds: typeof result.duration === 'number' ? result.duration : null,
  }
}

export function getSignedMediaUrl(publicId, type = 'IMAGE', deliveryType = 'upload') {
  if (!publicId || !isCloudinaryConfigured || deliveryType !== 'authenticated') {
    return null
  }
  return cloudinary.url(publicId, {
    resource_type: type === 'VIDEO' ? 'video' : 'image',
    type: deliveryType,
    secure: true,
    sign_url: true,
  })
}

export function getSignedVideoPosterUrl(publicId, deliveryType = 'upload') {
  if (!publicId || !isCloudinaryConfigured) {
    return null
  }
  return cloudinary.url(publicId, {
    resource_type: 'video',
    type: deliveryType,
    format: 'jpg',
    secure: true,
    sign_url: deliveryType === 'authenticated',
  })
}

export function deleteCloudinaryImage(publicId) {
  return cloudinary.uploader.destroy(publicId, { resource_type: 'image' })
}

export function deleteCloudinaryAsset(publicId, { type = 'IMAGE', deliveryType = 'upload' } = {}) {
  if (!publicId || !isCloudinaryConfigured) {
    return Promise.resolve({ result: 'skipped' })
  }
  return cloudinary.uploader.destroy(publicId, {
    resource_type: type === 'VIDEO' ? 'video' : 'image',
    type: deliveryType,
    invalidate: true,
  })
}
