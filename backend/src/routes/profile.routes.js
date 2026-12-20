import { Router } from 'express'
import { z } from 'zod'
import { getProfile, updateProfile } from '../controllers/profile.controller.js'
import { authenticate } from '../middleware/auth.js'
import { requireCsrf } from '../middleware/csrf.js'
import { validate } from '../middleware/validate.js'
import { httpUrlSchema } from '../utils/validation.js'

const router = Router()
const profileSchema = z.object({ body: z.object({
  name: z.string().trim().min(2).max(100).optional(),
  headline: z.string().trim().max(180).nullable().optional(),
  bio: z.string().trim().max(3000).nullable().optional(),
  department: z.string().trim().max(120).nullable().optional(),
  graduationYear: z.number().int().min(1950).max(new Date().getFullYear() + 8).nullable().optional(),
  location: z.string().trim().max(120).nullable().optional(),
  company: z.string().trim().max(120).nullable().optional(),
  jobTitle: z.string().trim().max(120).nullable().optional(),
  website: httpUrlSchema(500).nullable().optional(),
  profileImageUrl: httpUrlSchema(1000).nullable().optional(),
  coverImageUrl: httpUrlSchema(1000).nullable().optional(),
}).strict() })

router.use(authenticate)
router.get('/:userId', validate(z.object({ params: z.object({ userId: z.string().uuid() }) })), getProfile)
router.patch('/me', requireCsrf, validate(profileSchema), updateProfile)

export default router
