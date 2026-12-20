import { Router } from 'express'
import { z } from 'zod'
import { adminCsrfToken, adminCurrentUser, adminLogin, adminLogout, adminRefresh } from '../controllers/adminAuth.controller.js'
import { authenticateAdmin } from '../middleware/auth.js'
import { requireAdminCsrf } from '../middleware/csrf.js'
import { rateLimit } from '../middleware/rateLimit.js'
import { validate } from '../middleware/validate.js'

const router = Router()
const adminAuthLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10 })
const adminLoginSchema = z.object({
  body: z.object({
    email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
    password: z.string().min(1).max(72),
  }),
})

router.get('/csrf', adminCsrfToken)
router.post('/login', adminAuthLimiter, requireAdminCsrf, validate(adminLoginSchema), adminLogin)
router.post('/refresh', requireAdminCsrf, adminRefresh)
router.post('/logout', requireAdminCsrf, adminLogout)
router.get('/me', authenticateAdmin, adminCurrentUser)

export default router
