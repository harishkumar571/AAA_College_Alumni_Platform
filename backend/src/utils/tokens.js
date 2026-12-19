import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'

export function signAccessToken(user, sessionId) {
  return jwt.sign({ sub: user.id, role: user.role, alumniVerified: user.alumniVerified, sid: sessionId }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN })
}

export function signRefreshToken(userId, sessionId) {
  return jwt.sign({ sub: userId, sid: sessionId }, env.JWT_REFRESH_SECRET, { expiresIn: '7d' })
}
