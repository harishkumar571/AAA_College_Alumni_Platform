import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'

export function signAccessToken(user, sessionId, portal = 'member') {
  return jwt.sign({ sub: user.id, role: user.role, alumniVerified: user.alumniVerified, sid: sessionId, portal }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN })
}

export function signRefreshToken(userId, sessionId, portal = 'member') {
  return jwt.sign({ sub: userId, sid: sessionId, portal }, env.JWT_REFRESH_SECRET, { expiresIn: '7d' })
}
