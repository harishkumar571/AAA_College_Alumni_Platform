import { prisma } from '../config/database.js'

const pageSchema = (value, fallback) => Math.max(1, Number.parseInt(value, 10) || fallback)
const takeSchema = (value) => Math.min(30, Math.max(1, Number.parseInt(value, 10) || 12))

export async function getPublicStats(_req, res) {
  const now = new Date()
  const [alumni, opportunities, upcomingEvents] = await Promise.all([
    prisma.user.count({ where: { role: 'ALUMNI', alumniVerified: true } }),
    prisma.job.count({ where: { status: 'PUBLISHED', OR: [{ closesAt: null }, { closesAt: { gte: now } }] } }),
    prisma.event.count({ where: { status: 'PUBLISHED', startsAt: { gte: now } } }),
  ])
  res.json({ data: { alumni, opportunities, upcomingEvents } })
}

export async function listPublicAlumni(req, res) {
  const page = pageSchema(req.query.page, 1)
  const limit = takeSchema(req.query.limit)
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 80) : ''
  const department = typeof req.query.department === 'string' ? req.query.department.trim().slice(0, 80) : ''
  const year = Number.parseInt(req.query.graduationYear, 10)
  const where = {
    role: 'ALUMNI', alumniVerified: true,
    ...(department ? { department: { contains: department, mode: 'insensitive' } } : {}),
    ...(Number.isInteger(year) ? { graduationYear: year } : {}),
    ...(search ? { OR: [
      { name: { contains: search, mode: 'insensitive' } },
      { headline: { contains: search, mode: 'insensitive' } },
      { company: { contains: search, mode: 'insensitive' } },
      { location: { contains: search, mode: 'insensitive' } },
    ] } : {}),
  }
  const [items, total] = await Promise.all([
    prisma.user.findMany({ where, select: { id: true, name: true, headline: true, department: true, graduationYear: true, location: true, company: true, jobTitle: true, profileImageUrl: true }, orderBy: [{ name: 'asc' }, { createdAt: 'desc' }], skip: (page - 1) * limit, take: limit }),
    prisma.user.count({ where }),
  ])
  res.json({ data: items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } })
}

export async function listPublicEvents(req, res) {
  const page = pageSchema(req.query.page, 1)
  const limit = takeSchema(req.query.limit)
  const now = new Date()
  const where = { status: 'PUBLISHED', startsAt: { gte: now } }
  const [items, total] = await Promise.all([
    prisma.event.findMany({ where, select: { id: true, title: true, description: true, location: true, startsAt: true, endsAt: true, registrationUrl: true, creator: { select: { name: true, role: true } } }, orderBy: { startsAt: 'asc' }, skip: (page - 1) * limit, take: limit }),
    prisma.event.count({ where }),
  ])
  res.json({ data: items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } })
}

export async function listPublicJobs(req, res) {
  const page = pageSchema(req.query.page, 1)
  const limit = takeSchema(req.query.limit)
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 80) : ''
  const where = { status: 'PUBLISHED', OR: [{ closesAt: null }, { closesAt: { gte: new Date() } }], ...(search ? { AND: [{ OR: [{ title: { contains: search, mode: 'insensitive' } }, { company: { contains: search, mode: 'insensitive' } }, { location: { contains: search, mode: 'insensitive' } }] }] } : {}) }
  const [items, total] = await Promise.all([
    prisma.job.findMany({ where, select: { id: true, title: true, company: true, description: true, location: true, employmentType: true, applicationUrl: true, isInternship: true, closesAt: true, createdAt: true, creator: { select: { name: true, role: true } } }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
    prisma.job.count({ where }),
  ])
  res.json({ data: items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } })
}
