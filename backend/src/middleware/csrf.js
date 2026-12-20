import { timingSafeEqual } from 'node:crypto'

function createCsrfMiddleware(cookieName) {
  return (req, res, next) => {
    const cookieToken = req.cookies?.[cookieName]
    const headerToken = req.get('x-csrf-token')
    if (!cookieToken || !headerToken || cookieToken.length !== headerToken.length || !timingSafeEqual(Buffer.from(cookieToken), Buffer.from(headerToken))) {
      return res.status(403).json({ error: 'Request verification failed; refresh and try again' })
    }
    next()
  }
}

export const requireCsrf = createCsrfMiddleware('csrfToken')
export const requireAdminCsrf = createCsrfMiddleware('adminCsrfToken')
