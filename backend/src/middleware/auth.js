import jwt from 'jsonwebtoken'
import { prisma } from '../config/database.js'
import { env } from '../config/env.js'

export function authenticate(req, res, next) {
  const token = req.cookies?.accessToken ?? req.headers.authorization?.replace(/^Bearer\s+/i, '')
  if (!token) return res.status(401).json({ error: 'Authentication required' })

  try {
    const claims = jwt.verify(token, env.JWT_SECRET)
    if (claims.portal === 'admin') {
      return res.status(401).json({ error: 'Invalid or expired authentication token' })
    }
    req.user = claims
    next()
  } catch {
    return res.status(401).json({ error: 'Invalid or expired authentication token' })
  }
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
