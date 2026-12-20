import { prisma } from '../config/database.js'
import { getAllowlistSummary } from '../services/allowlist.service.js'
import { AppError } from '../utils/AppError.js'

export async function listUsers(req, res) {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1)
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20))
  const role = ['STUDENT', 'STAFF', 'ALUMNI', 'ADMIN'].includes(req.query.role) ? req.query.role : undefined
  const accountStatus = ['ACTIVE', 'DENIED', 'DELETED'].includes(req.query.accountStatus)
    ? req.query.accountStatus
    : undefined
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 80) : ''
  const where = {
    ...(role ? { role } : {}),
    ...(accountStatus ? { accountStatus } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
            { department: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  }
  const [data, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        accountStatus: true,
        alumniVerified: true,
        canPublish: true,
        department: true,
        graduationYear: true,
        profileImageUrl: true,
        createdAt: true,
        accessDeniedAt: true,
        accessDeniedReason: true,
        deletedAt: true,
        deletedReason: true,
        allowlistEntry: { select: { id: true, status: true, grantedAt: true, registeredAt: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.user.count({ where }),
  ])
  res.json({ data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } })
}

export async function listAdminQueue(_req, res) {
  const [alumni, permissions, reports] = await Promise.all([
    prisma.user.findMany({
      where: { role: 'ALUMNI', alumniVerified: false, accountStatus: 'ACTIVE' },
      select: { id: true, name: true, email: true, department: true, graduationYear: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
      take: 100,
    }),
    prisma.permissionRequest.findMany({
      where: { status: 'PENDING' },
      include: { student: { select: { id: true, name: true, email: true } } },
      orderBy: { createdAt: 'asc' },
      take: 100,
    }),
    prisma.report.findMany({
      where: { status: { in: ['OPEN', 'REVIEWING'] } },
      include: {
        author: { select: { id: true, name: true } },
        post: { select: { id: true, body: true, author: { select: { name: true } } } },
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
    }),
  ])
  res.json({ data: { alumni, permissions, reports } })
}

export async function verifyAlumni(req, res) {
  const user = await prisma.user.findUnique({
    where: { id: req.params.userId },
    select: { id: true, role: true, accountStatus: true },
  })
  if (!user || user.role !== 'ALUMNI' || user.accountStatus === 'DELETED') {
    throw new AppError('Pending alumni account not found', 404)
  }
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { alumniVerified: req.validated.body.verified, canPublish: req.validated.body.verified },
  })
  await prisma.notification.create({
    data: {
      recipientId: user.id,
      actorId: req.user.sub,
      type: 'ANNOUNCEMENT',
      message: req.validated.body.verified
        ? 'authorized your alumni account for community publishing'
        : 'updated your alumni authorization status',
    },
  })
  res.json({ data: { id: updated.id, role: updated.role, alumniVerified: updated.alumniVerified, canPublish: updated.canPublish } })
}

export async function platformMetrics(_req, res) {
  const [
    students,
    alumni,
    unverifiedAlumni,
    staff,
    admins,
    registeredMembers,
    deniedMembers,
    deletedMembers,
    legacyAccounts,
    posts,
    jobs,
    events,
    openReports,
    pendingPermissions,
    allowlist,
  ] = await Promise.all([
    prisma.user.count({ where: { role: 'STUDENT', accountStatus: 'ACTIVE' } }),
    prisma.user.count({ where: { role: 'ALUMNI', alumniVerified: true, accountStatus: 'ACTIVE' } }),
    prisma.user.count({ where: { role: 'ALUMNI', alumniVerified: false, accountStatus: 'ACTIVE' } }),
    prisma.user.count({ where: { role: { in: ['STAFF', 'ADMIN'] }, accountStatus: 'ACTIVE' } }),
    prisma.user.count({ where: { role: 'ADMIN', accountStatus: 'ACTIVE' } }),
    prisma.user.count({ where: { role: { in: ['STUDENT', 'ALUMNI'] }, accountStatus: { not: 'DELETED' } } }),
    prisma.user.count({ where: { role: { in: ['STUDENT', 'ALUMNI'] }, accountStatus: 'DENIED' } }),
    prisma.user.count({ where: { role: { in: ['STUDENT', 'ALUMNI'] }, accountStatus: 'DELETED' } }),
    prisma.user.count({
      where: { role: { in: ['STUDENT', 'ALUMNI'] }, accountStatus: { not: 'DELETED' }, allowlistEntry: null },
    }),
    prisma.post.count({ where: { isModerated: false } }),
    prisma.job.count(),
    prisma.event.count(),
    prisma.report.count({ where: { status: { in: ['OPEN', 'REVIEWING'] } } }),
    prisma.permissionRequest.count({ where: { status: 'PENDING' } }),
    getAllowlistSummary(),
  ])

  res.json({
    data: {
      students,
      alumni,
      unverifiedAlumni,
      staff,
      admins,
      registeredMembers,
      deniedMembers,
      deletedMembers,
      legacyAccounts,
      posts,
      jobs,
      events,
      openReports,
      pendingPermissions,
      allowlist,
    },
  })
}
