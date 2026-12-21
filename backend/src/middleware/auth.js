import jwt from 'jsonwebtoken'
import { prisma } from '../config/database.js'
import { env } from '../config/env.js'

export async function authenticate(req, res, next) {
  const token = req.cookies?.accessToken ?? req.headers.authorization?.replace(/^Bearer\s+/i, '')
  if (!token) return res.status(401).json({ error: 'Authentication required' })

  let claims
  try {
    claims = jwt.verify(token, env.JWT_SECRET)
  } catch {
    return res.status(401).json({ error: 'Invalid or expired authentication token' })
  }

  if (claims.portal === 'admin' || !claims.sid) {
    return res.status(401).json({ error: 'Invalid or expired authentication token' })
  }

  const session = await prisma.authSession.findUnique({
    where: { id: claims.sid },
    include: { user: { select: { id: true, role: true, alumniVerified: true, accountStatus: true } } },
  })
  if (!session || session.userId !== claims.sub || session.revokedAt || session.expiresAt <= new Date()) {
    return res.status(401).json({ error: 'Invalid or expired authentication token' })
  }

  if (session.user.accountStatus === 'DENIED') {
    return res.status(403).json({ error: 'Your account access has been denied by college administration' })
  }
  if (session.user.accountStatus === 'DELETED') {
    return res.status(403).json({ error: 'This account is no longer active' })
  }

  req.user = {
    ...claims,
    role: session.user.role,
    alumniVerified: session.user.alumniVerified,
    accountStatus: session.user.accountStatus,
  }
  next()
}

export async function optionalAuthenticate(req, _res, next) {
  req.user = null
  const token = req.cookies?.accessToken ?? req.headers.authorization?.replace(/^Bearer\s+/i, '')
  if (!token) return next()

  let claims
  try {
    claims = jwt.verify(token, env.JWT_SECRET)
  } catch {
    return next()
  }

  if (claims.portal === 'admin' || !claims.sid) return next()

  try {
    const session = await prisma.authSession.findUnique({
      where: { id: claims.sid },
      include: { user: { select: { id: true, role: true, alumniVerified: true, accountStatus: true } } },
    })
    if (
      session &&
      session.userId === claims.sub &&
      !session.revokedAt &&
      session.expiresAt > new Date() &&
      session.user.accountStatus === 'ACTIVE'
    ) {
      req.user = {
        ...claims,
        role: session.user.role,
        alumniVerified: session.user.alumniVerified,
        accountStatus: session.user.accountStatus,
      }
    }
  } catch {
    req.user = null
  }
  next()
}

export async function authenticateAdmin(req, res, next) {
  const token = req.cookies?.adminAccessToken ?? req.headers.authorization?.replace(/^Bearer\s+/i, '')
  if (!token) return res.status(401).json({ error: 'Administrator authentication required' })

  let claims
  try {
    claims = jwt.verify(token, env.JWT_SECRET)
  } catch {
    return res.status(401).json({ error: 'Invalid or expired administrator session' })
  }

  if (claims.portal !== 'admin' || !claims.sid) {
    return res.status(401).json({ error: 'Invalid or expired administrator session' })
  }

  const session = await prisma.authSession.findUnique({
    where: { id: claims.sid },
    include: { user: { select: { id: true, role: true } } },
  })
  if (!session || session.userId !== claims.sub || session.revokedAt || session.expiresAt <= new Date()) {
    return res.status(401).json({ error: 'Invalid or expired administrator session' })
  }
  if (session.user.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Administrator access is required' })
  }

  req.user = { ...claims, role: session.user.role }
  next()
}

export function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to perform this action' })
    }
    next()
  }
}
