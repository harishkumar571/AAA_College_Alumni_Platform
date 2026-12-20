import multer from 'multer'

const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const avatarMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
    fields: 0,
  },
  fileFilter: (_req, file, callback) => {
    if (!allowedMimeTypes.has(file.mimetype)) {
      const error = new Error('Only JPEG, PNG, GIF, and WebP images are allowed')
      error.statusCode = 415
      error.isOperational = true
      return callback(error)
    }
    callback(null, true)
  },
})

export const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
    fields: 0,
  },
  fileFilter: (_req, file, callback) => {
    if (!avatarMimeTypes.has(file.mimetype)) {
      const error = new Error('Only JPG, PNG, and WebP profile images are allowed')
      error.statusCode = 415
      error.isOperational = true
      return callback(error)
    }
    callback(null, true)
  },
})
