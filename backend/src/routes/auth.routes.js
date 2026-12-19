import { Router } from 'express'
import { z } from 'zod'
import { csrfToken, currentUser, login, logout, refresh, register } from '../controllers/auth.controller.js'
import { authenticate } from '../middleware/auth.js'
import { requireCsrf } from '../middleware/csrf.js'
import { rateLimit } from '../middleware/rateLimit.js'
import { validate } from '../middleware/validate.js'

const router = Router()
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10 })
const credentialsSchema = z.object({ body: z.object({ email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()), password: z.string().min(10).max(72) }) })
const registrationSchema = z.object({ body: z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(10).max(72),
  name: z.string().trim().min(2).max(100),
  role: z.enum(['STUDENT', 'ALUMNI']),
}) })

router.get('/csrf', csrfToken)
router.post('/register', authLimiter, requireCsrf, validate(registrationSchema), register)
router.post('/login', authLimiter, requireCsrf, validate(credentialsSchema), login)
router.post('/refresh', requireCsrf, refresh)
router.post('/logout', requireCsrf, logout)
router.get('/me', authenticate, currentUser)

export default router
