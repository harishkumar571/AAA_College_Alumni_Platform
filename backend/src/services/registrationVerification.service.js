import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { env, isDevOtpBypassEnabled } from '../config/env.js'
import { prisma } from '../config/database.js'
import { AppError } from '../utils/AppError.js'
import { checkRegistrationAuthorization, normalizeAllowlistEmail } from './allowlist.service.js'
import { sendRegistrationVerificationEmail } from './email.service.js'

const OTP_TTL_MS = 10 * 60 * 1000
const VERIFIED_TOKEN_TTL_MS = 15 * 60 * 1000
const RESEND_COOLDOWN_MS = 60 * 1000
const MAX_OTP_ATTEMPTS = 5
const REGISTRATION_PURPOSE = 'REGISTRATION'

export function hashOtpCode(code, challengeId) {
  return createHmac('sha256', env.JWT_SECRET).update(`${challengeId}:${code}`).digest('hex')
}

export function digestVerificationToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

export async function assertEligibleForRegistration(email) {
  const existingUser = await prisma.user.findUnique({
    where: { email },
    select: { id: true, accountStatus: true },
  })
  if (existingUser) {
    if (existingUser.accountStatus === 'DELETED' || existingUser.accountStatus === 'DENIED') {
      throw new AppError('This email address is not eligible for registration.', 403)
    }
    throw new AppError('An account with this email already exists. Please log in instead.', 409)
  }

  const authCheck = await checkRegistrationAuthorization(email)
  if (!authCheck.authorized) {
    if (authCheck.record?.status === 'REVOKED') {
      throw new AppError('Registration access for this email has been revoked by college administration.', 403)
    }
    if (authCheck.record?.registeredUserId) {
      throw new AppError('An account with this email already exists. Please log in instead.', 409)
    }
    throw new AppError('This email address is not authorized by the college for registration.', 403)
  }

  return authCheck
}

export async function checkRegistrationEligibility({ email: rawEmail }) {
  const email = normalizeAllowlistEmail(rawEmail)
  const authCheck = await assertEligibleForRegistration(email)
  return {
    eligible: true,
    otpRequired: !isDevOtpBypassEnabled(),
    assignedRole: authCheck.assignedRole,
  }
}

export async function requestRegistrationOtp({ email: rawEmail }) {
  const email = normalizeAllowlistEmail(rawEmail)
  await assertEligibleForRegistration(email)

  const now = new Date()
  const recentChallenge = await prisma.emailVerificationChallenge.findFirst({
    where: {
      email,
      purpose: REGISTRATION_PURPOSE,
      lastSentAt: { gt: new Date(now.getTime() - RESEND_COOLDOWN_MS) },
    },
    orderBy: { lastSentAt: 'desc' },
  })

  if (recentChallenge) {
    throw new AppError('Please wait before requesting another verification code.', 429)
  }

  await prisma.emailVerificationChallenge.updateMany({
    where: { email, purpose: REGISTRATION_PURPOSE, consumedAt: null },
    data: { consumedAt: now },
  })

  const challengeId = randomUUID()
  const code = randomInt(100000, 1000000).toString()
  const expiresAt = new Date(now.getTime() + OTP_TTL_MS)

  await prisma.emailVerificationChallenge.create({
    data: {
      id: challengeId,
      email,
      purpose: REGISTRATION_PURPOSE,
      codeHash: hashOtpCode(code, challengeId),
      attempts: 0,
      maxAttempts: MAX_OTP_ATTEMPTS,
      expiresAt,
      lastSentAt: now,
    },
  })

  try {
    await sendRegistrationVerificationEmail({ email, code, expiresAt })
  } catch (error) {
    await prisma.emailVerificationChallenge.update({
      where: { id: challengeId },
      data: { consumedAt: new Date() },
    })
    throw error
  }

  return {
    message: 'Verification code sent to your email address.',
    expiresInSeconds: OTP_TTL_MS / 1000,
    cooldownSeconds: RESEND_COOLDOWN_MS / 1000,
  }
}

export async function verifyRegistrationOtp({ email: rawEmail, code }) {
  const email = normalizeAllowlistEmail(rawEmail)
  const authCheck = await assertEligibleForRegistration(email)

  const now = new Date()
  const challenge = await prisma.emailVerificationChallenge.findFirst({
    where: {
      email,
      purpose: REGISTRATION_PURPOSE,
      consumedAt: null,
    },
    orderBy: { createdAt: 'desc' },
  })

  if (!challenge || challenge.expiresAt <= now) {
    throw new AppError('Invalid or expired verification code.', 400)
  }

  if (challenge.attempts >= challenge.maxAttempts) {
    throw new AppError('Too many verification attempts. Please request a new verification code.', 429)
  }

  const submittedHash = Buffer.from(hashOtpCode(code, challenge.id), 'utf8')
  const storedHash = Buffer.from(challenge.codeHash, 'utf8')
  const matches = submittedHash.length === storedHash.length && timingSafeEqual(submittedHash, storedHash)

  if (!matches) {
    await prisma.emailVerificationChallenge.update({
      where: { id: challenge.id },
      data: { attempts: { increment: 1 } },
    })
    throw new AppError('Invalid or expired verification code.', 400)
  }

  const verificationToken = randomBytes(32).toString('hex')
  await prisma.emailVerificationChallenge.update({
    where: { id: challenge.id },
    data: {
      verificationToken: digestVerificationToken(verificationToken),
      verifiedAt: now,
      expiresAt: new Date(now.getTime() + VERIFIED_TOKEN_TTL_MS),
    },
  })

  return {
    verified: true,
    verificationToken,
    assignedRole: authCheck.assignedRole,
  }
}
