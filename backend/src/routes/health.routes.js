import { Router } from 'express'
import { prisma } from '../config/database.js'
import { isCloudinaryConfigured } from '../config/cloudinary.js'
import { verifyCloudinaryConnection } from '../services/cloudinary.service.js'

const router = Router()
router.get('/', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    return res.status(200).json({
      success: true,
      message: 'College Alumni API is running',
      database: 'connected',
    })
  } catch {
    return res.status(503).json({
      success: false,
      message: 'College Alumni API is running',
      database: 'disconnected',
    })
  }
})

router.get('/cloudinary', async (_req, res) => {
  if (!isCloudinaryConfigured) {
    return res.status(503).json({ success: false, cloudinary: 'not_configured' })
  }

  try {
    await verifyCloudinaryConnection()
    return res.status(200).json({ success: true, cloudinary: 'connected' })
  } catch {
    return res.status(503).json({ success: false, cloudinary: 'unavailable' })
  }
})

export default router
