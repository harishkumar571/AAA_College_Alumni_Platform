import { PostCategory, ReactionType } from '@prisma/client'
import { Router } from 'express'
import { z } from 'zod'
import { mediaLimits } from '../config/mediaLimits.js'
import {
  addComment,
  createPermissionRequest,
  createPost,
  deletePost,
  getPostById,
  listComments,
  listCustomCategories,
  listPosts,
  listSavedPosts,
  reportPost,
  reviewPermissionRequest,
  reviewReport,
  toggleLike,
  toggleSave,
  updatePost,
} from '../controllers/posts.controller.js'
import { authenticate, authorize } from '../middleware/auth.js'
import { requireCsrf } from '../middleware/csrf.js'
import { validate } from '../middleware/validate.js'
import { AUDIENCE_ROLES } from '../utils/postVisibility.js'
import { httpUrlSchema } from '../utils/validation.js'

const router = Router()
const postCategories = Object.values(PostCategory)
const reactionTypes = Object.values(ReactionType)
const audienceRolesSchema = z.array(z.enum(AUDIENCE_ROLES)).min(1, 'Select at least one audience role')
const idParams = z.object({ params: z.object({ postId: z.string().uuid() }) })
const reactionSchema = z.object({
  params: z.object({ postId: z.string().uuid() }),
  body: z.object({ type: z.enum(reactionTypes).optional() }).optional().default({}),
})
const listPostsSchema = z.object({
  query: z.object({
    category: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.enum(postCategories).optional(),
    ),
  }),
})

const optionalText = (max) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().max(max).optional(),
  )

const optionalUrl = (max) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    httpUrlSchema(max).optional(),
  )

const eventDetailsSchema = z.object({
  title: z.string().trim().min(3, 'Event title must be at least 3 characters').max(160),
  location: optionalText(200),
  startsAt: z.string().datetime('Provide a valid event date and time'),
  endsAt: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().datetime().optional(),
  ),
  registrationUrl: optionalUrl(1000),
})

const jobDetailsSchema = z.object({
  title: z.string().trim().min(3, 'Opportunity title must be at least 3 characters').max(160),
  company: z.string().trim().min(2, 'Company or organization name is required').max(160),
  location: optionalText(200),
  employmentType: optionalText(80),
  duration: optionalText(80),
  applicationUrl: optionalUrl(1000),
  closesAt: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().datetime().optional(),
  ),
})

const createSchema = z.object({
  body: z.object({
    category: z.enum(postCategories).default('OTHERS'),
    customCategory: z.preprocess(
      (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : value),
      z.string().max(50).optional().nullable(),
    ),
    title: optionalText(180),
    body: z.string().trim().max(5000).optional().default(''),
    visibleToRoles: audienceRolesSchema.optional().default(AUDIENCE_ROLES),
    mediaIds: z.array(z.string().uuid()).max(mediaLimits.imageMaxCount).optional().default([]),
    clientMutationId: optionalText(128),
    eventDetails: eventDetailsSchema.optional(),
    jobDetails: jobDetailsSchema.optional(),
  }).superRefine((data, ctx) => {
    if (data.category === 'OTHERS' && (!data.customCategory || data.customCategory.length < 2)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['customCategory'],
        message: 'Provide a category name of at least 2 characters for Others posts',
      })
    }
    if (data.category === 'EVENT') {
      if (!data.eventDetails) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['eventDetails'],
          message: 'Event title, date, and details are required for Event posts',
        })
      }
      if (data.body.length < 10) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['body'],
          message: 'Event description must be at least 10 characters',
        })
      }
    } else if (data.category === 'JOB' || data.category === 'INTERNSHIP') {
      if (!data.jobDetails) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['jobDetails'],
          message: 'Title and company are required for Job and Internship posts',
        })
      }
      if (data.body.length < 10) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['body'],
          message: 'Opportunity description must be at least 10 characters',
        })
      }
    } else if (data.body.length === 0 && data.mediaIds.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['body'],
        message: 'Add post text or attach at least one image or video',
      })
    }
  }),
})

const updateSchema = z.object({
  body: z.object({
    category: z.enum(postCategories).optional(),
    title: optionalText(180).nullable(),
    body: z.string().trim().min(1, 'Post text cannot be empty').max(5000).optional(),
    customCategory: z.preprocess(
      (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : value),
      z.string().min(2).max(50).nullable().optional(),
    ),
    visibleToRoles: audienceRolesSchema.optional(),
    eventDetails: eventDetailsSchema.partial().optional(),
    jobDetails: jobDetailsSchema.partial().optional(),
  }).strict(),
})

const commentSchema = z.object({ body: z.object({ body: z.string().trim().min(1).max(2000) }) })
const reportSchema = z.object({ body: z.object({ reason: z.string().trim().min(3).max(1000) }) })
const requestSchema = z.object({ body: z.object({ reason: z.string().trim().min(10).max(2000) }) })
const permissionReviewSchema = z.object({
  params: z.object({ requestId: z.string().uuid() }),
  body: z.object({ status: z.enum(['APPROVED', 'REJECTED']), reviewNote: z.string().trim().max(1000).optional() }),
})
const reportReviewSchema = z.object({
  params: z.object({ reportId: z.string().uuid() }),
  body: z.object({ status: z.enum(['REVIEWING', 'RESOLVED', 'DISMISSED']), reviewNote: z.string().trim().max(1000).optional() }),
})

router.use(authenticate)
router.get('/custom-categories', listCustomCategories)
router.get('/saved', listSavedPosts)
router.get('/', validate(listPostsSchema), listPosts)
router.get('/:postId', validate(idParams), getPostById)
router.post('/', requireCsrf, validate(createSchema), createPost)
router.patch('/:postId', requireCsrf, validate(idParams.merge(updateSchema)), updatePost)
router.post('/permissions', requireCsrf, validate(requestSchema), createPermissionRequest)
router.patch('/permissions/:requestId/review', requireCsrf, authorize('STAFF', 'ADMIN'), validate(permissionReviewSchema), reviewPermissionRequest)
router.patch('/reports/:reportId/review', requireCsrf, authorize('STAFF', 'ADMIN'), validate(reportReviewSchema), reviewReport)
router.post('/:postId/comments', requireCsrf, validate(idParams.merge(commentSchema)), addComment)
router.get('/:postId/comments', validate(idParams), listComments)
router.post('/:postId/likes', requireCsrf, validate(reactionSchema), toggleLike)
router.post('/:postId/save', requireCsrf, validate(idParams), toggleSave)
router.post('/:postId/reports', requireCsrf, validate(idParams.merge(reportSchema)), reportPost)
router.delete('/:postId', requireCsrf, validate(idParams), deletePost)

export default router
