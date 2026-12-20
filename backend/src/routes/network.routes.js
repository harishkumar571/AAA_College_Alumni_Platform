import { Router } from 'express'
import { z } from 'zod'
import {
  getUnreadMessageCount,
  listConnections,
  listConversations,
  listMembers,
  listMentors,
  listMentorshipRequests,
  listMessages,
  requestConnection,
  requestMentorship,
  respondToConnection,
  respondToMentorship,
  sendMessage,
} from '../controllers/network.controller.js'
import { authenticate } from '../middleware/auth.js'
import { requireCsrf } from '../middleware/csrf.js'
import { rateLimit } from '../middleware/rateLimit.js'
import { validate } from '../middleware/validate.js'

const router = Router()
const connectLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 40 })
const messageLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30 })

const respondConnectionSchema = z.object({
  params: z.object({ requestId: z.string().uuid() }),
  body: z.object({ status: z.enum(['ACCEPTED', 'REJECTED']) }),
})
const respondMentorshipSchema = z.object({
  params: z.object({ requestId: z.string().uuid() }),
  body: z.object({ status: z.enum(['ACCEPTED', 'REJECTED']) }),
})
const connectionMessageSchema = z.object({ body: z.object({ message: z.string().trim().max(500).optional() }) })
const mentorshipRequestSchema = z.object({ body: z.object({ message: z.string().trim().min(10).max(2000) }) })
const sendMessageSchema = z.object({ body: z.object({ recipientId: z.string().uuid(), body: z.string().trim().min(1).max(4000) }) })

router.use(authenticate)
router.get('/members', listMembers)
router.get('/connections', listConnections)
router.post('/connections/:userId', connectLimiter, requireCsrf, validate(z.object({ params: z.object({ userId: z.string().uuid() }) }).merge(connectionMessageSchema)), requestConnection)
router.patch('/connections/:requestId/respond', requireCsrf, validate(respondConnectionSchema), respondToConnection)
router.get('/mentors', listMentors)
router.get('/mentorships', listMentorshipRequests)
router.post('/mentorships/:userId', requireCsrf, validate(z.object({ params: z.object({ userId: z.string().uuid() }) }).merge(mentorshipRequestSchema)), requestMentorship)
router.patch('/mentorships/:requestId/respond', requireCsrf, validate(respondMentorshipSchema), respondToMentorship)
router.get('/conversations', listConversations)
router.get('/messages/unread-count', getUnreadMessageCount)
router.get('/conversations/:userId', validate(z.object({ params: z.object({ userId: z.string().uuid() }) })), listMessages)
router.post('/messages', messageLimiter, requireCsrf, validate(sendMessageSchema), sendMessage)

export default router
