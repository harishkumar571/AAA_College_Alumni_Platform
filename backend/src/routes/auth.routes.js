import { Router } from 'express'
import { z } from 'zod'
import { checkRegistrationEmail, csrfToken, currentUser, login, logout, refresh, register, registrationConfig, requestRegistrationVerification, verifyRegistrationCode } from '../controllers/auth.controller.js'
import { authenticate } from '../middleware/auth.js'
import { requireCsrf } from '../middleware/csrf.js'
import { rateLimit } from '../middleware/rateLimit.js'
import { validate } from '../middleware/validate.js'

const router = Router()
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10 })
const otpLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 15 })
const normalizedEmail = z.string().trim().email().max(254).transform((value) => value.toLowerCase())
const credentialsSchema = z.object({ body: z.object({ email: normalizedEmail, password: z.string().min(10).max(72) }) })
const requestOtpSchema = z.object({ body: z.object({ email: normalizedEmail }) })
const verifyOtpSchema = z.object({ body: z.object({ email: normalizedEmail, code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code') }) })
const optionalText = (max) => z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().max(max).optional())
const publicRegistrationRoles = ['STUDENT', 'ALUMNI', 'STAFF']
const registrationSchema = z.object({
  body: z.object({
    email: normalizedEmail,
    password: z.string().min(10).max(72),
    name: z.string().trim().min(2).max(100),
    role: z.enum(publicRegistrationRoles, {
      errorMap: () => ({ message: 'Select Student, Alumni, or Staff role' }),
    }).optional(),
    verificationToken: optionalText(128),
    department: optionalText(120),
    graduationYear: z.preprocess(
      (v) => (v === '' || v === null || v === undefined ? undefined : v),
      z.coerce.number().int().min(1950).max(new Date().getFullYear() + 8).optional(),
    ),
    company: optionalText(120),
    jobTitle: optionalText(120),
    headline: optionalText(180),
  }).strict(),
})

router.get('/csrf', csrfToken)
router.get('/registration/config', registrationConfig)
router.post('/registration/check-eligibility', otpLimiter, requireCsrf, validate(requestOtpSchema), checkRegistrationEmail)
router.post('/registration/request-otp', otpLimiter, requireCsrf, validate(requestOtpSchema), requestRegistrationVerification)
router.post('/registration/verify-otp', otpLimiter, requireCsrf, validate(verifyOtpSchema), verifyRegistrationCode)
router.post('/register', authLimiter, requireCsrf, validate(registrationSchema), register)
router.post('/login', authLimiter, requireCsrf, validate(credentialsSchema), login)
router.post('/refresh', requireCsrf, refresh)
router.post('/logout', requireCsrf, logout)
router.get('/me', authenticate, currentUser)

export default router
