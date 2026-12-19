import cloudinary, { isCloudinaryConfigured } from '../config/cloudinary.js'
import { AppError } from '../utils/AppError.js'

function requireCloudinary() {
  if (!isCloudinaryConfigured) {
    throw new AppError('Image storage is not configured', 503)
  }
}

export async function verifyCloudinaryConnection() {
  requireCloudinary()
  const result = await cloudinary.api.ping()
  if (result.status !== 'ok') {
    throw new AppError('Image storage is unavailable', 503)
  }
  return true
}

export function uploadImageBuffer(buffer) {
  requireCloudinary()

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: 'college-alumni-platform/images',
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

export function deleteCloudinaryImage(publicId) {
  return cloudinary.uploader.destroy(publicId, { resource_type: 'image' })
}
