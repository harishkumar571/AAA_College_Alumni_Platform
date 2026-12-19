import { createHash, randomBytes, randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { prisma } from '../config/database.js'
import { hashPassword, verifyPassword } from '../utils/password.js'
import { signAccessToken, signRefreshToken } from '../utils/tokens.js'
import { AppError } from '../utils/AppError.js'

const userFields = { id: true, email: true, name: true, role: true, alumniVerified: true, canPublish: true, headline: true, department: true, graduationYear: true, profileImageUrl: true, createdAt: true }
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

export async function register(req, res) {
  const { email, password, name, role } = req.validated.body
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } })
  if (existing) throw new AppError('An account with this email already exists', 409)
  const user = await prisma.user.create({
    data: { email, name, passwordHash: await hashPassword(password), role, alumniVerified: false, canPublish: false },
    select: userFields,
  })
  await createSession(user, res)
  res.status(201).json({ user, verification: role === 'ALUMNI' ? 'pending' : undefined })
}

export async function login(req, res) {
  const { email, password } = req.validated.body
  const user = await prisma.user.findUnique({ where: { email } })
  const valid = user ? await verifyPassword(password, user.passwordHash) : false
  if (!valid) throw new AppError('Email or password is incorrect', 401)
  await createSession(user, res)
  const { passwordHash: _passwordHash, ...safeUser } = user
  res.json({ user: Object.fromEntries(Object.entries(safeUser).filter(([key]) => Object.hasOwn(userFields, key))) })
}

export async function currentUser(req, res) {
  const user = await prisma.user.findUnique({ where: { id: req.user.sub }, select: userFields })
  if (!user) throw new AppError('Authentication required', 401)
  res.json({ user })
}

export async function refresh(req, res) {
  const token = req.cookies?.refreshToken
  if (!token) throw new AppError('Authentication required', 401)
  let claims
  try { claims = jwt.verify(token, env.JWT_REFRESH_SECRET) } catch { throw new AppError('Session expired; please log in again', 401) }
  const session = await prisma.authSession.findUnique({ where: { id: claims.sid }, include: { user: { select: userFields } } })
  if (!session || session.userId !== claims.sub || session.revokedAt || session.expiresAt <= new Date() || session.tokenHash !== digest(token)) {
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
