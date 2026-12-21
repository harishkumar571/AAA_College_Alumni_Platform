import { Router } from 'express'
import { z } from 'zod'
import {
  cancelConnectionRequest,
  getFilterOptions,
  getUnreadMessageCount,
  globalSearch,
  listConnections,
  listConversations,
  listMembers,
  listMentors,
  listMentorshipRequests,
  listMessages,
  removeConnection,
  requestConnection,
  requestMentorship,
  respondToConnection,
  respondToMentorship,
  sendMessage,
  sharePostInMessages,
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
const connectionUserParams = z.object({ params: z.object({ userId: z.string().uuid() }) })
const connectionMessageSchema = z.object({ body: z.object({ message: z.string().trim().max(500).optional() }) })
const mentorshipRequestSchema = z.object({ body: z.object({ message: z.string().trim().min(10).max(2000) }) })
const sendMessageSchema = z.object({ body: z.object({ recipientId: z.string().uuid(), body: z.string().trim().min(1).max(4000) }) })
const sharePostSchema = z.object({
  body: z.object({
    postId: z.string().uuid(),
    recipientIds: z.array(z.string().uuid()).min(1).max(20),
    message: z.string().trim().max(2000).optional().default(''),
  }),
})

router.use(authenticate)
router.get('/filter-options', getFilterOptions)
router.get('/global-search', globalSearch)
router.get('/members', listMembers)
router.get('/connections', listConnections)
router.post('/connections/:userId', connectLimiter, requireCsrf, validate(connectionUserParams.merge(connectionMessageSchema)), requestConnection)
router.delete('/connections/:userId/request', connectLimiter, requireCsrf, validate(connectionUserParams), cancelConnectionRequest)
router.delete('/connections/:userId', connectLimiter, requireCsrf, validate(connectionUserParams), removeConnection)
router.patch('/connections/:requestId/respond', requireCsrf, validate(respondConnectionSchema), respondToConnection)
router.get('/mentors', listMentors)
router.get('/mentorships', listMentorshipRequests)
router.post('/mentorships/:userId', requireCsrf, validate(connectionUserParams.merge(mentorshipRequestSchema)), requestMentorship)
router.patch('/mentorships/:requestId/respond', requireCsrf, validate(respondMentorshipSchema), respondToMentorship)
router.get('/conversations', listConversations)
router.get('/messages/unread-count', getUnreadMessageCount)
router.get('/conversations/:userId', validate(connectionUserParams), listMessages)
router.post('/messages', messageLimiter, requireCsrf, validate(sendMessageSchema), sendMessage)
router.post('/messages/share-post', messageLimiter, requireCsrf, validate(sharePostSchema), sharePostInMessages)

export default router
