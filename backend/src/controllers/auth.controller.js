import { createHash, randomBytes, randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { env, isDevOtpBypassEnabled, isDirectRegistrationEnabled } from '../config/env.js'
import { prisma } from '../config/database.js'
import { checkRegistrationAuthorization, markAllowlistRegistered, normalizeAllowlistEmail } from '../services/allowlist.service.js'
import { checkRegistrationEligibility, digestVerificationToken, requestRegistrationOtp, verifyRegistrationOtp } from '../services/registrationVerification.service.js'
import { hashPassword, verifyPassword } from '../utils/password.js'
import { signAccessToken, signRefreshToken } from '../utils/tokens.js'
import { AppError } from '../utils/AppError.js'

const userFields = {
  id: true,
  email: true,
  name: true,
  role: true,
  accountStatus: true,
  alumniVerified: true,
  canPublish: true,
  headline: true,
  department: true,
  graduationYear: true,
  company: true,
  jobTitle: true,
  profileImageUrl: true,
  createdAt: true,
}

function shouldUseOpenRegistration(req) {
  if (typeof req.app?.locals?.openRegistrationOverride === 'boolean') {
    return req.app.locals.openRegistrationOverride
  }
  return isDirectRegistrationEnabled()
}
const digest = (value) => createHash('sha256').update(value).digest('hex')
const cookieOptions = { httpOnly: true, secure: env.NODE_ENV === 'production', sameSite: 'strict', path: '/' }

function issueCsrf(res) {
  const token = randomBytes(32).toString('hex')
  res.cookie('csrfToken', token, { httpOnly: false, secure: env.NODE_ENV === 'production', sameSite: 'strict', path: '/' })
  return token
}

async function createSession(user, res) {
  const sessionId = randomUUID()
  const refreshToken = signRefreshToken(user.id, sessionId)
  await prisma.authSession.create({ data: { id: sessionId, userId: user.id, tokenHash: digest(refreshToken), expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) } })
  res.cookie('accessToken', signAccessToken(user, sessionId), { ...cookieOptions, maxAge: 60 * 60 * 1000 })
  res.cookie('refreshToken', refreshToken, { ...cookieOptions, maxAge: 7 * 24 * 60 * 60 * 1000 })
  issueCsrf(res)
}

export function csrfToken(_req, res) {
  issueCsrf(res)
  res.status(204).end()
}

export function registrationConfig(req, res) {
  const openRegistration = shouldUseOpenRegistration(req)
  const devBypass = isDevOtpBypassEnabled()
  res.json({
    otpRequired: !openRegistration && !devBypass,
    openRegistration,
    allowedRoles: openRegistration ? ['STUDENT', 'ALUMNI', 'STAFF'] : undefined,
    mode: openRegistration
      ? (env.NODE_ENV === 'production' ? 'production_direct' : 'open_local')
      : devBypass
        ? 'development_bypass'
        : 'email_otp',
  })
}

export async function checkRegistrationEmail(req, res) {
  const result = await checkRegistrationEligibility({ email: req.validated.body.email })
  res.status(200).json(result)
}

export async function requestRegistrationVerification(req, res) {
  if (isDevOtpBypassEnabled()) {
    throw new AppError('Email OTP verification is currently disabled in development bypass mode.', 400)
  }
  const result = await requestRegistrationOtp({ email: req.validated.body.email })
  res.status(200).json(result)
}

export async function verifyRegistrationCode(req, res) {
  const result = await verifyRegistrationOtp({
    email: req.validated.body.email,
    code: req.validated.body.code,
  })
  res.status(200).json(result)
}

export async function register(req, res) {
  const openRegistration = shouldUseOpenRegistration(req)

  if (env.NODE_ENV === 'production' && (env.ALLOW_DEV_REGISTRATION_WITHOUT_OTP || env.ALLOW_OPEN_LOCAL_REGISTRATION === 'true')) {
    throw new AppError('Restricted college identity verification is required in production.', 503)
  }

  const {
    email: rawEmail,
    password,
    name,
    role: requestedRole,
    verificationToken,
    department,
    graduationYear,
    company,
    jobTitle,
    headline,
  } = req.validated.body
  const email = normalizeAllowlistEmail(rawEmail)
  const passwordHash = await hashPassword(password)
  const derivedHeadline = headline || (jobTitle && company ? `${jobTitle} at ${company}` : jobTitle || company || undefined)

  if (openRegistration) {
    const selectedRole = requestedRole || 'STUDENT'
    if (!['STUDENT', 'ALUMNI', 'STAFF'].includes(selectedRole)) {
      throw new AppError('Public registration supports Student, Alumni, or Staff roles only.', 403)
    }

    const user = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({ where: { email }, select: { id: true, accountStatus: true } })
      if (existing) {
        if (existing.accountStatus === 'DELETED' || existing.accountStatus === 'DENIED') {
          throw new AppError('This email address is not eligible for registration.', 403)
        }
        throw new AppError('An account with this email already exists', 409)
      }

      return tx.user.create({
        data: {
          email,
          name,
          passwordHash,
          role: selectedRole,
          accountStatus: 'ACTIVE',
          // Self-selected registration does not confer verified identity status.
          alumniVerified: false,
          canPublish: selectedRole === 'ALUMNI' || selectedRole === 'STAFF',
          ...(department ? { department } : {}),
          ...(graduationYear ? { graduationYear } : {}),
          ...(company ? { company } : {}),
          ...(jobTitle ? { jobTitle } : {}),
          ...(derivedHeadline ? { headline: derivedHeadline } : {}),
        },
        select: userFields,
      })
    })

    await createSession(user, res)
    return res.status(201).json({ user })
  }

  const devBypassActive = isDevOtpBypassEnabled()
  const now = new Date()

  if (!devBypassActive && !verificationToken) {
    throw new AppError('Email ownership verification is required before creating an account.', 403)
  }

  const tokenDigest = verificationToken ? digestVerificationToken(verificationToken) : null

  const user = await prisma.$transaction(async (tx) => {
    let verifiedAt = null

    if (!devBypassActive || tokenDigest) {
      const challenge = await tx.emailVerificationChallenge.findFirst({
        where: {
          email,
          purpose: 'REGISTRATION',
          verificationToken: tokenDigest,
          verifiedAt: { not: null },
          consumedAt: null,
          expiresAt: { gt: now },
        },
        orderBy: { verifiedAt: 'desc' },
      })

      if (!challenge) {
        throw new AppError('Email ownership verification is required before creating an account.', 403)
      }

      const claimed = await tx.emailVerificationChallenge.updateMany({
        where: { id: challenge.id, consumedAt: null },
        data: { consumedAt: now },
      })
      if (claimed.count !== 1) {
        throw new AppError('Email verification has already been used. Please request a new code.', 409)
      }
      verifiedAt = challenge.verifiedAt
    }

    const existing = await tx.user.findUnique({ where: { email }, select: { id: true, accountStatus: true } })
    if (existing) {
      if (existing.accountStatus === 'DELETED' || existing.accountStatus === 'DENIED') {
        throw new AppError('This email address is not eligible for registration.', 403)
      }
      throw new AppError('An account with this email already exists', 409)
    }

    const authCheck = await checkRegistrationAuthorization(email, tx)
    if (!authCheck.authorized) {
      if (authCheck.record?.status === 'REVOKED') {
        throw new AppError('Registration access for this email has been revoked by college administration.', 403)
      }
      if (authCheck.record?.registeredUserId) {
        throw new AppError('An account with this email already exists', 409)
      }
      throw new AppError('This email address is not authorized by the college for registration.', 403)
    }

    const isAlumni = authCheck.assignedRole === 'ALUMNI'
    const isStaff = authCheck.assignedRole === 'STAFF'
    const createdUser = await tx.user.create({
      data: {
        email,
        name,
        passwordHash,
        role: authCheck.assignedRole,
        accountStatus: 'ACTIVE',
        alumniVerified: isAlumni,
        canPublish: isAlumni || isStaff,
        emailVerifiedAt: verifiedAt,
        ...(department ? { department } : {}),
        ...(graduationYear ? { graduationYear } : {}),
        ...(company ? { company } : {}),
        ...(jobTitle ? { jobTitle } : {}),
        ...(derivedHeadline ? { headline: derivedHeadline } : {}),
      },
      select: userFields,
    })

    await markAllowlistRegistered({ allowlistId: authCheck.allowlistId, userId: createdUser.id }, tx)
    return createdUser
  })

  await createSession(user, res)
  res.status(201).json({ user, verification: user.role === 'ALUMNI' ? 'verified' : undefined })
}

export async function login(req, res) {
  const { email, password } = req.validated.body
  const user = await prisma.user.findUnique({ where: { email } })
  const valid = user ? await verifyPassword(password, user.passwordHash) : false
  if (!valid) throw new AppError('Email or password is incorrect', 401)
  if (user.accountStatus === 'DENIED') {
    throw new AppError('Your account access has been denied by college administration.', 403)
  }
  if (user.accountStatus === 'DELETED') {
    throw new AppError('This account is no longer active.', 403)
  }
  await createSession(user, res)
  const { passwordHash: _passwordHash, ...safeUser } = user
  res.json({ user: Object.fromEntries(Object.entries(safeUser).filter(([key]) => Object.hasOwn(userFields, key))) })
}

export async function currentUser(req, res) {
  const user = await prisma.user.findUnique({ where: { id: req.user.sub }, select: userFields })
  if (!user || user.accountStatus !== 'ACTIVE') throw new AppError('Authentication required', 401)
  res.json({ user })
}

export async function refresh(req, res) {
  const token = req.cookies?.refreshToken
  if (!token) throw new AppError('Authentication required', 401)
  let claims
  try { claims = jwt.verify(token, env.JWT_REFRESH_SECRET) } catch { throw new AppError('Session expired; please log in again', 401) }
  const session = await prisma.authSession.findUnique({ where: { id: claims.sid }, include: { user: { select: userFields } } })
  if (!session || session.userId !== claims.sub || session.revokedAt || session.expiresAt <= new Date() || session.tokenHash !== digest(token) || session.user.accountStatus !== 'ACTIVE') {
    throw new AppError('Session expired; please log in again', 401)
  }
  const nextRefreshToken = signRefreshToken(session.userId, session.id)
  await prisma.authSession.update({ where: { id: session.id }, data: { tokenHash: digest(nextRefreshToken), expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) } })
  res.cookie('accessToken', signAccessToken(session.user, session.id), { ...cookieOptions, maxAge: 60 * 60 * 1000 })
  res.cookie('refreshToken', nextRefreshToken, { ...cookieOptions, maxAge: 7 * 24 * 60 * 60 * 1000 })
  issueCsrf(res)
  res.json({ user: session.user })
}

export async function logout(req, res) {
  const token = req.cookies?.refreshToken
  if (token) {
    try {
      const claims = jwt.verify(token, env.JWT_REFRESH_SECRET)
      const session = await prisma.authSession.findUnique({ where: { id: claims.sid } })
      if (session && session.userId === claims.sub && session.tokenHash === digest(token) && !session.revokedAt) {
        await prisma.authSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } })
      }
    } catch {
      // Clearing invalid cookies is still safe and makes logout idempotent.
    }
  }
  res.clearCookie('accessToken', cookieOptions)
  res.clearCookie('refreshToken', cookieOptions)
  issueCsrf(res)
  res.status(204).end()
}
