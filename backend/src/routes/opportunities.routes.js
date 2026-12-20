import { Router } from 'express'
import { z } from 'zod'
import { createEvent, createJob, closeJob, registerForEvent } from '../controllers/opportunities.controller.js'
import { authenticate } from '../middleware/auth.js'
import { requireCsrf } from '../middleware/csrf.js'
import { validate } from '../middleware/validate.js'
import { httpUrlSchema } from '../utils/validation.js'

const router = Router()
const id = z.string().uuid()
const eventSchema = z.object({ body: z.object({ title: z.string().trim().min(3).max(160), description: z.string().trim().min(10).max(5000), location: z.string().trim().max(200).optional(), startsAt: z.string().datetime(), endsAt: z.string().datetime().optional(), registrationUrl: httpUrlSchema(1000).optional() }) })
const jobSchema = z.object({ body: z.object({ title: z.string().trim().min(3).max(160), company: z.string().trim().min(2).max(160), description: z.string().trim().min(10).max(5000), location: z.string().trim().max(200).optional(), employmentType: z.string().trim().max(80).optional(), applicationUrl: httpUrlSchema(1000).optional(), isInternship: z.boolean().default(false), closesAt: z.string().datetime().optional() }) })

router.post('/events', authenticate, requireCsrf, validate(eventSchema), createEvent)
router.post('/events/:eventId/registrations', authenticate, requireCsrf, validate(z.object({ params: z.object({ eventId: id }) })), registerForEvent)
router.post('/jobs', authenticate, requireCsrf, validate(jobSchema), createJob)
router.patch('/jobs/:jobId/close', authenticate, requireCsrf, validate(z.object({ params: z.object({ jobId: id }) })), closeJob)

export default router
