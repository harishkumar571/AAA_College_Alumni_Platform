import { prisma } from '../config/database.js'
import { AppError } from '../utils/AppError.js'

async function assertPublisher(userId) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, alumniVerified: true, canPublish: true } })
  if (!user) throw new AppError('Authentication required', 401)
  if (user.role === 'STUDENT' && !user.canPublish) throw new AppError('Publishing access must be approved by college staff', 403)
  if (user.role === 'ALUMNI' && !user.alumniVerified) throw new AppError('Alumni verification is required before publishing', 403)
}

export async function createEvent(req, res) {
  await assertPublisher(req.user.sub)
  const event = await prisma.event.create({ data: { ...req.validated.body, creatorId: req.user.sub, startsAt: new Date(req.validated.body.startsAt), endsAt: req.validated.body.endsAt ? new Date(req.validated.body.endsAt) : null } })
  res.status(201).json({ data: event })
}

export async function registerForEvent(req, res) {
  const event = await prisma.event.findUnique({ where: { id: req.params.eventId }, select: { id: true, status: true, startsAt: true } })
  if (!event || event.status !== 'PUBLISHED' || event.startsAt < new Date()) throw new AppError('Event registration is closed', 404)
  const registration = await prisma.eventRegistration.upsert({ where: { eventId_userId: { eventId: event.id, userId: req.user.sub } }, create: { eventId: event.id, userId: req.user.sub }, update: {} })
  res.status(201).json({ data: { id: registration.id, registered: true } })
}

export async function createJob(req, res) {
  await assertPublisher(req.user.sub)
  const job = await prisma.job.create({ data: { ...req.validated.body, creatorId: req.user.sub, closesAt: req.validated.body.closesAt ? new Date(req.validated.body.closesAt) : null } })
  res.status(201).json({ data: job })
}

export async function closeJob(req, res) {
  const job = await prisma.job.findUnique({ where: { id: req.params.jobId } })
  if (!job) throw new AppError('Opportunity not found', 404)
  if (job.creatorId !== req.user.sub && !['STAFF', 'ADMIN'].includes(req.user.role)) throw new AppError('You cannot update this opportunity', 403)
  const updated = await prisma.job.update({ where: { id: job.id }, data: { status: 'CLOSED' } })
  res.json({ data: updated })
}
