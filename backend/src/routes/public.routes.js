import { Router } from 'express'
import { getPublicFilterOptions, getPublicStats, listPublicAlumni, listPublicEvents, listPublicJobs } from '../controllers/public.controller.js'
import { optionalAuthenticate } from '../middleware/auth.js'

const router = Router()
router.get('/stats', optionalAuthenticate, getPublicStats)
router.get('/filter-options', getPublicFilterOptions)
router.get('/alumni', listPublicAlumni)
router.get('/events', optionalAuthenticate, listPublicEvents)
router.get('/jobs', optionalAuthenticate, listPublicJobs)

export default router
