import { Router } from 'express'
import { z } from 'zod'
import { listNotifications, markAllNotificationsRead, markNotificationRead } from '../controllers/notifications.controller.js'
import { authenticate } from '../middleware/auth.js'
import { requireCsrf } from '../middleware/csrf.js'
import { validate } from '../middleware/validate.js'

const router = Router()
router.use(authenticate)
router.get('/', listNotifications)
router.patch('/read-all', requireCsrf, markAllNotificationsRead)
router.patch('/:notificationId/read', requireCsrf, validate(z.object({ params: z.object({ notificationId: z.string().uuid() }) })), markNotificationRead)

export default router
