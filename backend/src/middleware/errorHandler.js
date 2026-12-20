import multer from 'multer'
import { ZodError } from 'zod'
import { AppError } from '../utils/AppError.js'

export function notFoundHandler(req, res) {
  res.status(404).json({ error: 'Route not found' })
}

export function errorHandler(error, _req, res, _next) {
  if (error instanceof ZodError) {
    return res.status(400).json({
      error: 'Invalid request',
      details: error.issues.map(({ path, message }) => ({ path: path.join('.'), message })),
    })
  }

  if (error instanceof multer.MulterError) {
    const tooLarge = error.code === 'LIMIT_FILE_SIZE'
    return res.status(tooLarge ? 413 : 400).json({
      error: tooLarge
        ? error.field === 'file'
          ? 'Uploaded file exceeds the maximum allowed size'
          : 'Image must be 5 MB or smaller'
        : 'Invalid upload request',
    })
  }

  if (error.statusCode === 415 && error.isOperational) {
    return res.status(415).json({ error: error.message })
  }

  const status = error instanceof AppError ? error.statusCode : error.type === 'entity.parse.failed' ? 400 : 500
  if (status >= 500) {
    console.error('Request failed', { name: error.name, code: error.code })
  }

  const message = error instanceof AppError
    ? error.message
    : status === 400
      ? 'Invalid request body'
      : 'Internal server error'
  return res.status(status).json({ error: message })
}
