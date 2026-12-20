import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import fsPromises from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import multer from 'multer'
import { mediaLimits } from '../config/mediaLimits.js'

const tempUploadDir = path.join(os.tmpdir(), 'aaa-alumni-uploads')
fs.mkdirSync(tempUploadDir, { recursive: true })

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => {
    fs.mkdirSync(tempUploadDir, { recursive: true })
    callback(null, tempUploadDir)
  },
  filename: (_req, _file, callback) => {
    callback(null, `${randomUUID()}.tmp`)
  },
})

export const postMediaUpload = multer({
  storage,
  limits: {
    fileSize: Math.max(mediaLimits.imageMaxBytes, mediaLimits.videoMaxBytes),
    files: 1,
    fields: 0,
  },
  fileFilter: (_req, file, callback) => {
    const allowed =
      mediaLimits.imageMimeTypes.has(file.mimetype) ||
      mediaLimits.videoMimeTypes.has(file.mimetype)
    if (!allowed) {
      const error = new Error('Only JPG, JPEG, PNG, WebP images and MP4, WebM videos are allowed')
      error.statusCode = 415
      error.isOperational = true
      return callback(error)
    }
    callback(null, true)
  },
})

export async function cleanupTempUpload(file) {
  if (!file?.path) return
  try {
    await fsPromises.unlink(file.path)
  } catch {
    // Ignore already-removed temp file
  }
}
