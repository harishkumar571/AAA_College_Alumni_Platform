import { prisma } from '../config/database.js'
import { AppError } from '../utils/AppError.js'

export async function listUsers(req, res) {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1)
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20))
  const role = ['STUDENT', 'STAFF', 'ALUMNI', 'ADMIN'].includes(req.query.role) ? req.query.role : undefined
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 80) : ''
  const where = { ...(role ? { role } : {}), ...(search ? { OR: [{ name: { contains: search, mode: 'insensitive' } }, { email: { contains: search, mode: 'insensitive' } }] } : {}) }
  const [data, total] = await Promise.all([
    prisma.user.findMany({ where, select: { id: true, name: true, email: true, role: true, alumniVerified: true, canPublish: true, createdAt: true }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
    prisma.user.count({ where }),
  ])
  res.json({ data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } })
}

export async function listAdminQueue(_req, res) {
  const [alumni, permissions, reports] = await Promise.all([
    prisma.user.findMany({ where: { role: 'ALUMNI', alumniVerified: false }, select: { id: true, name: true, email: true, department: true, graduationYear: true, createdAt: true }, orderBy: { createdAt: 'asc' }, take: 100 }),
    prisma.permissionRequest.findMany({ where: { status: 'PENDING' }, include: { student: { select: { id: true, name: true, email: true } } }, orderBy: { createdAt: 'asc' }, take: 100 }),
    prisma.report.findMany({ where: { status: { in: ['OPEN', 'REVIEWING'] } }, include: { author: { select: { id: true, name: true } }, post: { select: { id: true, body: true, author: { select: { name: true } } } } }, orderBy: { createdAt: 'asc' }, take: 100 }),
  ])
  res.json({ data: { alumni, permissions, reports } })
}

export async function verifyAlumni(req, res) {
  const user = await prisma.user.findUnique({ where: { id: req.params.userId }, select: { id: true, role: true } })
  if (!user || user.role !== 'ALUMNI') throw new AppError('Pending alumni account not found', 404)
  const updated = await prisma.user.update({ where: { id: user.id }, data: { alumniVerified: req.validated.body.verified } })
  await prisma.notification.create({ data: { recipientId: user.id, actorId: req.user.sub, type: 'ANNOUNCEMENT', message: req.validated.body.verified ? 'verified your alumni account' : 'updated your alumni verification status' } })
  res.json({ data: { id: updated.id, role: updated.role, alumniVerified: updated.alumniVerified } })
}

export async function platformMetrics(_req, res) {
  const [students, alumni, staff, posts, openReports, pendingPermissions] = await Promise.all([
    prisma.user.count({ where: { role: 'STUDENT' } }),
    prisma.user.count({ where: { role: 'ALUMNI', alumniVerified: true } }),
    prisma.user.count({ where: { role: { in: ['STAFF', 'ADMIN'] } } }),
    prisma.post.count({ where: { isModerated: false } }),
    prisma.report.count({ where: { status: { in: ['OPEN', 'REVIEWING'] } } }),
    prisma.permissionRequest.count({ where: { status: 'PENDING' } }),
  ])
  res.json({ data: { students, alumni, staff, posts, openReports, pendingPermissions } })
}
