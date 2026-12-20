import { createHash, randomBytes, randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { prisma } from '../config/database.js'
import { verifyPassword } from '../utils/password.js'
import { signAccessToken, signRefreshToken } from '../utils/tokens.js'
import { AppError } from '../utils/AppError.js'

const adminUserFields = { id: true, email: true, name: true, role: true, createdAt: true }
const digest = (value) => createHash('sha256').update(value).digest('hex')
const baseCookieOptions = { httpOnly: true, secure: env.NODE_ENV === 'production', sameSite: 'strict' }
const adminAccessCookieOptions = { ...baseCookieOptions, path: '/api/admin' }
const adminRefreshCookieOptions = { ...baseCookieOptions, path: '/api/admin/auth' }

function issueAdminCsrf(res) {
  const token = randomBytes(32).toString('hex')
  res.cookie('adminCsrfToken', token, {
    httpOnly: false,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
  })
  return token
}

async function createAdminSession(user, res) {
  const sessionId = randomUUID()
  const refreshToken = signRefreshToken(user.id, sessionId, 'admin')
  await prisma.authSession.create({
    data: {
      id: sessionId,
      userId: user.id,
      tokenHash: digest(refreshToken),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  })
  res.cookie('adminAccessToken', signAccessToken(user, sessionId, 'admin'), {
    ...adminAccessCookieOptions,
    maxAge: 60 * 60 * 1000,
  })
  res.cookie('adminRefreshToken', refreshToken, {
    ...adminRefreshCookieOptions,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  })
  issueAdminCsrf(res)
}

export function adminCsrfToken(_req, res) {
  issueAdminCsrf(res)
  res.status(204).end()
}

export async function adminLogin(req, res) {
  const { email, password } = req.validated.body
  const user = await prisma.user.findUnique({ where: { email } })
  const valid = user ? await verifyPassword(password, user.passwordHash) : false
  if (!valid || user.role !== 'ADMIN') {
    throw new AppError('Invalid email or password', 401)
  }

  await createAdminSession(user, res)
  res.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      createdAt: user.createdAt,
    },
  })
}

export async function adminCurrentUser(req, res) {
  const user = await prisma.user.findUnique({ where: { id: req.user.sub }, select: adminUserFields })
  if (!user || user.role !== 'ADMIN') {
    throw new AppError('Administrator authentication required', 401)
  }
  res.json({ user })
}

export async function adminRefresh(req, res) {
  const token = req.cookies?.adminRefreshToken
  if (!token) throw new AppError('Administrator authentication required', 401)

  let claims
  try {
    claims = jwt.verify(token, env.JWT_REFRESH_SECRET)
  } catch {
    throw new AppError('Administrator session expired; please sign in again', 401)
  }

  if (claims.portal !== 'admin' || !claims.sid) {
    throw new AppError('Administrator session expired; please sign in again', 401)
  }

  const session = await prisma.authSession.findUnique({
    where: { id: claims.sid },
    include: { user: { select: adminUserFields } },
  })
  if (
    !session ||
    session.userId !== claims.sub ||
    session.revokedAt ||
    session.expiresAt <= new Date() ||
    session.tokenHash !== digest(token) ||
    session.user.role !== 'ADMIN'
  ) {
    throw new AppError('Administrator session expired; please sign in again', 401)
  }

  const nextRefreshToken = signRefreshToken(session.userId, session.id, 'admin')
  await prisma.authSession.update({
    where: { id: session.id },
    data: {
      tokenHash: digest(nextRefreshToken),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  })
  res.cookie('adminAccessToken', signAccessToken(session.user, session.id, 'admin'), {
    ...adminAccessCookieOptions,
    maxAge: 60 * 60 * 1000,
  })
  res.cookie('adminRefreshToken', nextRefreshToken, {
    ...adminRefreshCookieOptions,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  })
  issueAdminCsrf(res)
  res.json({ user: session.user })
}

export async function adminLogout(req, res) {
  const token = req.cookies?.adminRefreshToken
  if (token) {
    try {
      const claims = jwt.verify(token, env.JWT_REFRESH_SECRET)
      if (claims.portal === 'admin' && claims.sid) {
        const session = await prisma.authSession.findUnique({ where: { id: claims.sid } })
        if (session && session.userId === claims.sub && session.tokenHash === digest(token) && !session.revokedAt) {
          await prisma.authSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } })
        }
      }
    } catch {
      // Clearing invalid cookies keeps logout idempotent.
    }
  }
  res.clearCookie('adminAccessToken', adminAccessCookieOptions)
  res.clearCookie('adminRefreshToken', adminRefreshCookieOptions)
  issueAdminCsrf(res)
  res.status(204).end()
}
