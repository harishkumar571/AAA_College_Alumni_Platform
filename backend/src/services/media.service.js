import { prisma } from '../config/database.js'
import { AppError } from '../utils/AppError.js'
import { deleteCloudinaryImage, uploadImageBuffer } from './cloudinary.service.js'

export async function saveUserImage({ buffer, userId, contentType, sizeBytes }) {
  const cloudAsset = await uploadImageBuffer(buffer)

  try {
    return await prisma.media.create({
      data: {
        ownerId: userId,
        type: 'IMAGE',
        url: cloudAsset.url,
        publicId: cloudAsset.publicId,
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
