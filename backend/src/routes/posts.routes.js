import { PostCategory } from '@prisma/client'
import { Router } from 'express'
import { z } from 'zod'
import { addComment, createPermissionRequest, createPost, deletePost, listComments, listPosts, listSavedPosts, reportPost, reviewPermissionRequest, reviewReport, toggleLike, toggleSave } from '../controllers/posts.controller.js'
import { authenticate, authorize } from '../middleware/auth.js'
import { requireCsrf } from '../middleware/csrf.js'
import { validate } from '../middleware/validate.js'

const router = Router()
const postCategories = Object.values(PostCategory)
const idParams = z.object({ params: z.object({ postId: z.string().uuid() }) })
const listPostsSchema = z.object({ query: z.object({ category: z.preprocess((value) => (typeof value === 'string' && value.trim() === '' ? undefined : value), z.enum(postCategories).optional()) }) })
const createSchema = z.object({ body: z.object({ category: z.enum(postCategories).default('NORMAL'), title: z.string().trim().max(180).optional(), body: z.string().trim().min(1).max(5000) }) })
const commentSchema = z.object({ body: z.object({ body: z.string().trim().min(1).max(2000) }) })
const reportSchema = z.object({ body: z.object({ reason: z.string().trim().min(3).max(1000) }) })
const requestSchema = z.object({ body: z.object({ reason: z.string().trim().min(10).max(2000) }) })
const permissionReviewSchema = z.object({ params: z.object({ requestId: z.string().uuid() }), body: z.object({ status: z.enum(['APPROVED', 'REJECTED']), reviewNote: z.string().trim().max(1000).optional() }) })
const reportReviewSchema = z.object({ params: z.object({ reportId: z.string().uuid() }), body: z.object({ status: z.enum(['REVIEWING', 'RESOLVED', 'DISMISSED']), reviewNote: z.string().trim().max(1000).optional() }) })

router.use(authenticate)
router.get('/saved', listSavedPosts)
router.get('/', validate(listPostsSchema), listPosts)
router.post('/', requireCsrf, validate(createSchema), createPost)
router.post('/permissions', requireCsrf, validate(requestSchema), createPermissionRequest)
router.patch('/permissions/:requestId/review', requireCsrf, authorize('STAFF', 'ADMIN'), validate(permissionReviewSchema), reviewPermissionRequest)
router.patch('/reports/:reportId/review', requireCsrf, authorize('STAFF', 'ADMIN'), validate(reportReviewSchema), reviewReport)
router.post('/:postId/comments', requireCsrf, validate(idParams.merge(commentSchema)), addComment)
router.get('/:postId/comments', validate(idParams), listComments)
router.post('/:postId/likes', requireCsrf, validate(idParams), toggleLike)
router.post('/:postId/save', requireCsrf, validate(idParams), toggleSave)
router.post('/:postId/reports', requireCsrf, validate(idParams.merge(reportSchema)), reportPost)
router.delete('/:postId', requireCsrf, validate(idParams), deletePost)

export default router
