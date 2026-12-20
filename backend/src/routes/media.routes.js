import { Router } from 'express'
import { uploadImage } from '../controllers/media.controller.js'
import { authenticate } from '../middleware/auth.js'
import { requireCsrf } from '../middleware/csrf.js'
import { imageUpload } from '../middleware/imageUpload.js'

const router = Router()

router.post('/images', authenticate, requireCsrf, imageUpload.single('image'), uploadImage)

export default router
