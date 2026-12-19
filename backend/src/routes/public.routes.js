import { Router } from 'express'
import { getPublicStats, listPublicAlumni, listPublicEvents, listPublicJobs } from '../controllers/public.controller.js'

const router = Router()
router.get('/stats', getPublicStats)
router.get('/alumni', listPublicAlumni)
router.get('/events', listPublicEvents)
router.get('/jobs', listPublicJobs)

export default router
