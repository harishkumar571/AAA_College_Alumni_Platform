import { Router } from 'express'
import { z } from 'zod'
import { listAdminQueue, listUsers, platformMetrics, verifyAlumni } from '../controllers/admin.controller.js'
import { authenticate, authorize } from '../middleware/auth.js'
import { requireCsrf } from '../middleware/csrf.js'
import { validate } from '../middleware/validate.js'

const router = Router()
router.use(authenticate, authorize('STAFF', 'ADMIN'))
router.get('/metrics', platformMetrics)
router.get('/users', listUsers)
router.get('/moderation/queue', listAdminQueue)
router.patch('/alumni/:userId/verification', requireCsrf, validate(z.object({ params: z.object({ userId: z.string().uuid() }), body: z.object({ verified: z.boolean() }) })), verifyAlumni)

export default router
