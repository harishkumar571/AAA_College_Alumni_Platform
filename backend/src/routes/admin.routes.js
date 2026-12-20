import { Router } from 'express'
import { z } from 'zod'
import { listAdminQueue, listUsers, platformMetrics, verifyAlumni } from '../controllers/admin.controller.js'
import { denyMemberAccess, getMemberProfile, restoreMemberAccess, softDeleteMember } from '../controllers/adminMembers.controller.js'
import { grantAllowlist, listAllowlist, restoreAllowlist, revokeAllowlist, updateAllowlistRole } from '../controllers/allowlist.controller.js'
import { env } from '../config/env.js'
import { authenticate, authenticateAdmin, authorize } from '../middleware/auth.js'
import { requireAdminCsrf, requireCsrf } from '../middleware/csrf.js'
import { validate } from '../middleware/validate.js'

const router = Router()
const emptyToUndefined = (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value)
const allowlistRoleSchema = z.enum(['STUDENT', 'ALUMNI'])
const allowlistIdParams = z.object({ allowlistId: z.string().uuid() })
const listAllowlistSchema = z.object({
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    search: z.string().trim().max(120).optional().default(''),
    role: z.preprocess(emptyToUndefined, allowlistRoleSchema.optional()),
    status: z.preprocess(emptyToUndefined, z.enum(['ACTIVE', 'REVOKED']).optional()),
    registrationStatus: z.preprocess(emptyToUndefined, z.enum(['REGISTERED', 'AWAITING_REGISTRATION']).optional()),
  }),
})
const grantAllowlistSchema = z.object({
  body: z.object({
    email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
    role: allowlistRoleSchema,
  }),
})
const updateRoleSchema = z.object({
  params: allowlistIdParams,
  body: z.object({ role: allowlistRoleSchema }),
})
const allowlistActionSchema = z.object({ params: allowlistIdParams })
const memberIdParams = z.object({ userId: z.string().uuid() })
const memberProfileSchema = z.object({ params: memberIdParams })
const memberReasonSchema = z.object({
  params: memberIdParams,
  body: z.object({ reason: z.string().trim().min(5, 'Reason must be at least 5 characters').max(500) }),
})

function isAdminPortalRequest(req) {
  return req.get('origin') === env.ADMIN_URL || Boolean(req.cookies?.adminAccessToken)
}

function authenticateAdminOrStaff(req, res, next) {
  if (isAdminPortalRequest(req)) {
    return authenticateAdmin(req, res, next)
  }
  return authenticate(req, res, (error) => {
    if (error) return next(error)
    return authorize('STAFF', 'ADMIN')(req, res, next)
  })
}

function requirePortalCsrf(req, res, next) {
  if (isAdminPortalRequest(req)) {
    return requireAdminCsrf(req, res, next)
  }
  return requireCsrf(req, res, next)
}

router.get('/allowlist', authenticateAdmin, validate(listAllowlistSchema), listAllowlist)
router.post('/allowlist', authenticateAdmin, requireAdminCsrf, validate(grantAllowlistSchema), grantAllowlist)
router.patch('/allowlist/:allowlistId/role', authenticateAdmin, requireAdminCsrf, validate(updateRoleSchema), updateAllowlistRole)
router.patch('/allowlist/:allowlistId/revoke', authenticateAdmin, requireAdminCsrf, validate(allowlistActionSchema), revokeAllowlist)
router.patch('/allowlist/:allowlistId/restore', authenticateAdmin, requireAdminCsrf, validate(allowlistActionSchema), restoreAllowlist)

router.get('/members/:userId', authenticateAdmin, validate(memberProfileSchema), getMemberProfile)
router.patch('/members/:userId/deny', authenticateAdmin, requireAdminCsrf, validate(memberReasonSchema), denyMemberAccess)
router.patch('/members/:userId/restore', authenticateAdmin, requireAdminCsrf, validate(memberProfileSchema), restoreMemberAccess)
router.patch('/members/:userId/delete', authenticateAdmin, requireAdminCsrf, validate(memberReasonSchema), softDeleteMember)

router.use(authenticateAdminOrStaff)
router.get('/metrics', platformMetrics)
router.get('/users', listUsers)
router.get('/moderation/queue', listAdminQueue)
router.patch('/alumni/:userId/verification', requirePortalCsrf, validate(z.object({ params: z.object({ userId: z.string().uuid() }), body: z.object({ verified: z.boolean() }) })), verifyAlumni)

export default router
