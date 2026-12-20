import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../config/database.js'
import { removeUnattachedMedia, uploadImage, uploadPostMedia } from '../controllers/media.controller.js'
import { authenticate } from '../middleware/auth.js'
import { requireCsrf } from '../middleware/csrf.js'
import { imageUpload } from '../middleware/imageUpload.js'
import { postMediaUpload } from '../middleware/postMediaUpload.js'
import { rateLimit } from '../middleware/rateLimit.js'
import { validate } from '../middleware/validate.js'
import { AppError } from '../utils/AppError.js'

const router = Router()
const postMediaLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30 })
const mediaIdSchema = z.object({ params: z.object({ mediaId: z.string().uuid() }) })

async function requireActivePublisher(req, _res, next) {
  const user = await prisma.user.findUnique({
    where: { id: req.user.sub },
    select: { role: true, accountStatus: true },
  })
  if (!user) return next(new AppError('Authentication required', 401))
  if (user.accountStatus !== 'ACTIVE') return next(new AppError('Your account is not active', 403))
  if (!['ALUMNI', 'STAFF'].includes(user.role)) {
    return next(new AppError('Only active alumni and staff accounts can upload post media', 403))
  }
  next()
}

router.post('/images', authenticate, requireCsrf, imageUpload.single('image'), uploadImage)
router.post(
  '/post-media',
  authenticate,
  requireCsrf,
  postMediaLimiter,
  requireActivePublisher,
  postMediaUpload.single('file'),
  uploadPostMedia,
)
router.delete('/:mediaId', authenticate, requireCsrf, validate(mediaIdSchema), removeUnattachedMedia)

export default router
