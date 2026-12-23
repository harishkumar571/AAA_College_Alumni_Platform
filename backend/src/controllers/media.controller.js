import { mediaLimits } from '../config/mediaLimits.js'
import { cleanupTempUpload, resolveUploadedVideoMime } from '../middleware/postMediaUpload.js'
import { deleteUnattachedUserMedia, saveUserImage, saveUserPostMedia } from '../services/media.service.js'
import { AppError } from '../utils/AppError.js'
import { detectImageType } from '../utils/imageSignature.js'
import { inspectPostImageFile, inspectPostVideoFile } from '../utils/mediaValidation.js'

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

export async function uploadPostMedia(req, res) {
  try {
    if (!req.file) {
      throw new AppError('A media file is required', 400)
    }

    const isImage = mediaLimits.imageMimeTypes.has(req.file.mimetype)
    const videoMime = !isImage ? resolveUploadedVideoMime(req.file) : null
    const isVideo = Boolean(videoMime)

    if (!isImage && !isVideo) {
      throw new AppError('Only JPG, JPEG, PNG, WebP images and MP4, WebM videos are supported', 415)
    }

    if (isImage) {
      if (req.file.size > mediaLimits.imageMaxBytes) {
        throw new AppError(
          `Images must be ${Math.round(mediaLimits.imageMaxBytes / (1024 * 1024))} MB or smaller`,
          413,
        )
      }
      const meta = await inspectPostImageFile(req.file.path, req.file.mimetype)
      const media = await saveUserPostMedia({
        filePath: req.file.path,
        userId: req.user.sub,
        mediaType: 'IMAGE',
        contentType: meta.mimeType,
        sizeBytes: req.file.size,
        width: meta.width,
        height: meta.height,
      })
      return res.status(201).json({ data: media })
    }

    if (req.file.size > mediaLimits.videoMaxBytes) {
      throw new AppError(
        `Videos must be ${Math.round(mediaLimits.videoMaxBytes / (1024 * 1024))} MB or smaller`,
        413,
      )
    }

    const videoMeta = await inspectPostVideoFile(req.file.path, videoMime)
    const media = await saveUserPostMedia({
      filePath: req.file.path,
      userId: req.user.sub,
      mediaType: 'VIDEO',
      contentType: videoMeta.mimeType,
      sizeBytes: req.file.size,
      durationSeconds: videoMeta.durationSeconds,
    })
    return res.status(201).json({ data: media })
  } finally {
    await cleanupTempUpload(req.file)
  }
}

export async function removeUnattachedMedia(req, res) {
  await deleteUnattachedUserMedia({
    mediaId: req.validated.params.mediaId,
    userId: req.user.sub,
  })
  res.status(204).end()
}
