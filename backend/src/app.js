import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { env } from './config/env.js'
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js'
import healthRoutes from './routes/health.routes.js'
import mediaRoutes from './routes/media.routes.js'
import authRoutes from './routes/auth.routes.js'
import publicRoutes from './routes/public.routes.js'
import postsRoutes from './routes/posts.routes.js'
import opportunitiesRoutes from './routes/opportunities.routes.js'
import profileRoutes from './routes/profile.routes.js'
import networkRoutes from './routes/network.routes.js'
import adminRoutes from './routes/admin.routes.js'
import adminAuthRoutes from './routes/adminAuth.routes.js'
import notificationsRoutes from './routes/notifications.routes.js'

export function createApp({
  enableAdminPortal = env.ENABLE_ADMIN_PORTAL,
  openRegistration,
} = {}) {
  const app = express()
  const trustProxyHops = env.TRUST_PROXY ?? (env.NODE_ENV === 'production' ? 1 : 0)
  if (trustProxyHops > 0) {
    app.set('trust proxy', trustProxyHops)
  }

  const allowedOrigins = new Set([env.FRONTEND_URL])
  if (env.CORS_ORIGINS) {
    for (const origin of env.CORS_ORIGINS.split(',').map((item) => item.trim()).filter(Boolean)) {
      allowedOrigins.add(origin)
    }
  }
  if (enableAdminPortal) {
    allowedOrigins.add(env.ADMIN_URL)
  }

  if (typeof openRegistration === 'boolean') {
    app.locals.openRegistrationOverride = openRegistration
  }

  app.disable('x-powered-by')
  app.use(helmet())
  app.use(cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin)) return callback(null, true)
      return callback(null, false)
    },
    credentials: true,
  }))
  app.use(express.json({ limit: '1mb' }))
  app.use(cookieParser())
  app.use('/api/health', healthRoutes)
  app.use('/api/auth', authRoutes)
  app.use('/api/public', publicRoutes)
  app.use('/api/posts', postsRoutes)
  app.use('/api', opportunitiesRoutes)
  app.use('/api/profiles', profileRoutes)
  app.use('/api/network', networkRoutes)
  if (enableAdminPortal) {
    app.use('/api/admin/auth', adminAuthRoutes)
    app.use('/api/admin', adminRoutes)
  }
  app.use('/api/notifications', notificationsRoutes)
  app.use('/api/media', mediaRoutes)
  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}

const app = createApp()
export default app
