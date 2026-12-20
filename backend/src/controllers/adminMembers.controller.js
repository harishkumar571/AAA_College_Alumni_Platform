import { prisma } from '../config/database.js'
import { AppError } from '../utils/AppError.js'

const memberDetailSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  accountStatus: true,
  canPublish: true,
  alumniVerified: true,
  emailVerifiedAt: true,
  headline: true,
  bio: true,
  department: true,
  graduationYear: true,
  location: true,
  company: true,
  jobTitle: true,
  website: true,
  profileImageUrl: true,
  createdAt: true,
  updatedAt: true,
  accessDeniedAt: true,
  accessDeniedReason: true,
  accessDeniedBy: { select: { id: true, name: true, email: true } },
  accessRestoredAt: true,
  accessRestoredBy: { select: { id: true, name: true, email: true } },
  deletedAt: true,
  deletedReason: true,
  deletedBy: { select: { id: true, name: true, email: true } },
  allowlistEntry: {
    select: {
      id: true,
      assignedRole: true,
      status: true,
      grantedAt: true,
      registeredAt: true,
      grantedBy: { select: { id: true, name: true, email: true } },
    },
  },
  _count: {
    select: {
      posts: true,
      comments: true,
      connectionRequestsSent: true,
      connectionRequestsReceived: true,
      messagesSent: true,
    },
  },
}

function assertManageableMember(user) {
  if (!user) {
    throw new AppError('Member account not found', 404)
  }
  if (['ADMIN', 'STAFF'].includes(user.role)) {
    throw new AppError('Administrator and staff accounts cannot be modified through member management', 403)
  }
}

export async function getMemberProfile(req, res) {
  const userId = req.validated.params.userId
  const [user, activeSessions] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: memberDetailSelect }),
    prisma.authSession.count({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    }),
  ])

  if (!user) throw new AppError('Member account not found', 404)
  if (['ADMIN', 'STAFF'].includes(user.role)) {
    throw new AppError('Administrator and staff accounts are not managed here', 403)
  }

  res.json({
    data: {
      ...user,
      accountOrigin: user.allowlistEntry ? 'ALLOWLIST' : 'LEGACY',
      activeSessions,
    },
  })
}

export async function denyMemberAccess(req, res) {
  const userId = req.validated.params.userId
  const { reason } = req.validated.body
  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, accountStatus: true },
  })
  assertManageableMember(target)

  if (target.accountStatus === 'DELETED') {
    throw new AppError('Deleted accounts cannot be modified with access denial', 409)
  }
  if (target.accountStatus === 'DENIED') {
    throw new AppError('Member access is already denied', 409)
  }

  const now = new Date()
  const updated = await prisma.$transaction(async (tx) => {
    const member = await tx.user.update({
      where: { id: userId },
      data: {
        accountStatus: 'DENIED',
        accessDeniedAt: now,
        accessDeniedReason: reason,
        accessDeniedById: req.user.sub,
      },
      select: memberDetailSelect,
    })

    await tx.authSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: now },
    })

    return member
  })

  res.json({
    data: {
      ...updated,
      accountOrigin: updated.allowlistEntry ? 'ALLOWLIST' : 'LEGACY',
    },
  })
}

export async function restoreMemberAccess(req, res) {
  const userId = req.validated.params.userId
  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, accountStatus: true },
  })
  assertManageableMember(target)

  if (target.accountStatus === 'DELETED') {
    throw new AppError('Soft-deleted accounts cannot be restored via access restoration', 409)
  }
  if (target.accountStatus !== 'DENIED') {
    throw new AppError('Member account is already active', 409)
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      accountStatus: 'ACTIVE',
      accessRestoredAt: new Date(),
      accessRestoredById: req.user.sub,
    },
    select: memberDetailSelect,
  })

  res.json({
    data: {
      ...updated,
      accountOrigin: updated.allowlistEntry ? 'ALLOWLIST' : 'LEGACY',
    },
  })
}

export async function softDeleteMember(req, res) {
  const userId = req.validated.params.userId
  const { reason } = req.validated.body
  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, accountStatus: true },
  })
  assertManageableMember(target)

  if (target.accountStatus === 'DELETED') {
    throw new AppError('Member account is already deleted', 409)
  }

  const now = new Date()
  const updated = await prisma.$transaction(async (tx) => {
    const member = await tx.user.update({
      where: { id: userId },
      data: {
        accountStatus: 'DELETED',
        deletedAt: now,
        deletedReason: reason,
        deletedById: req.user.sub,
      },
      select: memberDetailSelect,
    })

    await tx.authSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: now },
    })

    return member
  })

  res.json({
    data: {
      ...updated,
      accountOrigin: updated.allowlistEntry ? 'ALLOWLIST' : 'LEGACY',
    },
  })
}
