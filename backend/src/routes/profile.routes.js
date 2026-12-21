import { Router } from 'express'
import { z } from 'zod'
import { getProfile, removeAvatar, updateProfile, uploadAvatar } from '../controllers/profile.controller.js'
import { authenticate } from '../middleware/auth.js'
import { requireCsrf } from '../middleware/csrf.js'
import { avatarUpload } from '../middleware/imageUpload.js'
import { rateLimit } from '../middleware/rateLimit.js'
import { validate } from '../middleware/validate.js'
import { httpUrlSchema } from '../utils/validation.js'

const router = Router()
const avatarLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20 })
const profileSchema = z.object({ body: z.object({
  name: z.string().trim().min(2).max(100).optional(),
  headline: z.string().trim().max(180).nullable().optional(),
  bio: z.string().trim().max(3000).nullable().optional(),
  department: z.string().trim().max(120).nullable().optional(),
  workingField: z.string().trim().max(120).nullable().optional(),
  skills: z.array(z.string().trim().min(1).max(60)).max(25).optional(),
  graduationYear: z.number().int().min(1950).max(new Date().getFullYear() + 8).nullable().optional(),
  location: z.string().trim().max(120).nullable().optional(),
  company: z.string().trim().max(120).nullable().optional(),
  jobTitle: z.string().trim().max(120).nullable().optional(),
  website: httpUrlSchema(500).nullable().optional(),
  profileImageUrl: httpUrlSchema(1000).nullable().optional(),
  coverImageUrl: httpUrlSchema(1000).nullable().optional(),
}).strict() })

router.use(authenticate)
router.post('/me/avatar', requireCsrf, avatarLimiter, avatarUpload.single('avatar'), uploadAvatar)
router.delete('/me/avatar', requireCsrf, removeAvatar)
router.get('/:userId', validate(z.object({ params: z.object({ userId: z.string().uuid() }) })), getProfile)
router.patch('/me', requireCsrf, validate(profileSchema), updateProfile)

export default router
