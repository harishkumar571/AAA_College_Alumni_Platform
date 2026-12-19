import { AppError } from '../utils/AppError.js'
import { detectImageType } from '../utils/imageSignature.js'
import { saveUserImage } from '../services/media.service.js'

export async function uploadImage(req, res) {
  if (!req.file) {
    throw new AppError('An image file is required', 400)
  }

  const detectedType = detectImageType(req.file.buffer)
  if (!detectedType || detectedType !== req.file.mimetype) {
    throw new AppError('The uploaded file is not a supported image', 415)
  }

  const media = await saveUserImage({
    buffer: req.file.buffer,
    userId: req.user.sub,
    contentType: detectedType,
    sizeBytes: req.file.size,
  })

  res.status(201).json({ data: media })
}
