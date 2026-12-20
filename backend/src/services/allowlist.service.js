import { prisma } from '../config/database.js'
import { AppError } from '../utils/AppError.js'

export const ALLOWED_ALLOWLIST_ROLES = ['STUDENT', 'ALUMNI']

const allowlistInclude = {
  grantedBy: { select: { id: true, name: true, email: true } },
  revokedBy: { select: { id: true, name: true, email: true } },
  restoredBy: { select: { id: true, name: true, email: true } },
  registeredUser: { select: { id: true, name: true, email: true, role: true, createdAt: true } },
}

export function normalizeAllowlistEmail(email) {
  return String(email ?? '').trim().toLowerCase()
}

export function serializeAllowlistEntry(entry) {
  return {
    id: entry.id,
    email: entry.email,
    assignedRole: entry.assignedRole,
    status: entry.status,
    registrationStatus: entry.registeredUserId ? 'REGISTERED' : 'AWAITING_REGISTRATION',
    grantedAt: entry.grantedAt,
    revokedAt: entry.revokedAt,
    restoredAt: entry.restoredAt,
    registeredAt: entry.registeredAt,
    updatedAt: entry.updatedAt,
    grantedBy: entry.grantedBy ?? null,
    revokedBy: entry.revokedBy ?? null,
    restoredBy: entry.restoredBy ?? null,
    registeredUser: entry.registeredUser ?? null,
  }
}

/**
 * Reusable Phase 2C registration authorization check.
 * Verifies whether a normalized email has an active, unclaimed allowlist entry.
 */
export async function checkRegistrationAuthorization(email, db = prisma) {
  const normalized = normalizeAllowlistEmail(email)
  if (!normalized) {
    return { authorized: false, reason: 'Email address is required', assignedRole: null, allowlistId: null }
  }

  const record = await db.authorizedEmail.findUnique({
    where: { email: normalized },
  })

  if (!record) {
    return { authorized: false, reason: 'Email is not authorized for registration', assignedRole: null, allowlistId: null }
  }
  if (record.status !== 'ACTIVE') {
    return { authorized: false, reason: 'Email registration authorization has been revoked', assignedRole: null, allowlistId: record.id }
  }
  if (record.registeredUserId) {
    return { authorized: false, reason: 'Email has already completed registration', assignedRole: null, allowlistId: record.id }
  }
  if (!ALLOWED_ALLOWLIST_ROLES.includes(record.assignedRole)) {
    return { authorized: false, reason: 'Assigned role is not eligible for member registration', assignedRole: null, allowlistId: record.id }
  }

  return {
    authorized: true,
    reason: null,
    assignedRole: record.assignedRole,
    allowlistId: record.id,
  }
}

/**
 * Reusable Phase 2C atomic claim helper to link a newly registered user to their allowlist record.
 */
export async function markAllowlistRegistered({ allowlistId, userId }, tx) {
  const now = new Date()
  const result = await tx.authorizedEmail.updateMany({
    where: { id: allowlistId, status: 'ACTIVE', registeredUserId: null },
    data: { registeredUserId: userId, registeredAt: now },
  })
  if (result.count !== 1) {
    throw new AppError('Email authorization is no longer available for registration', 409)
  }
}

export async function getAllowlistSummary(db = prisma) {
  const [total, students, alumni, active, revoked, awaitingRegistration, registered] = await Promise.all([
    db.authorizedEmail.count(),
    db.authorizedEmail.count({ where: { assignedRole: 'STUDENT', status: 'ACTIVE' } }),
    db.authorizedEmail.count({ where: { assignedRole: 'ALUMNI', status: 'ACTIVE' } }),
    db.authorizedEmail.count({ where: { status: 'ACTIVE' } }),
    db.authorizedEmail.count({ where: { status: 'REVOKED' } }),
    db.authorizedEmail.count({ where: { status: 'ACTIVE', registeredUserId: null } }),
    db.authorizedEmail.count({ where: { registeredUserId: { not: null } } }),
  ])

  return { total, students, alumni, active, revoked, awaitingRegistration, registered }
}

export async function listAllowlistEntries({ page = 1, limit = 20, search = '', role, status, registrationStatus }) {
  const where = {
    ...(role ? { assignedRole: role } : {}),
    ...(status ? { status } : {}),
    ...(registrationStatus === 'REGISTERED'
      ? { registeredUserId: { not: null } }
      : registrationStatus === 'AWAITING_REGISTRATION'
        ? { registeredUserId: null }
        : {}),
    ...(search
      ? {
          OR: [
            { email: { contains: search, mode: 'insensitive' } },
            { grantedBy: { is: { name: { contains: search, mode: 'insensitive' } } } },
            { grantedBy: { is: { email: { contains: search, mode: 'insensitive' } } } },
          ],
        }
      : {}),
  }

  const [rows, total, summary] = await Promise.all([
    prisma.authorizedEmail.findMany({
      where,
      include: allowlistInclude,
      orderBy: [{ grantedAt: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.authorizedEmail.count({ where }),
    getAllowlistSummary(),
  ])

  return {
    data: rows.map(serializeAllowlistEntry),
    summary,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  }
}

export async function grantAllowlistAccess({ email: rawEmail, role, adminId }) {
  if (!ALLOWED_ALLOWLIST_ROLES.includes(role)) {
    throw new AppError('Assigned role must be STUDENT or ALUMNI', 400)
  }

  const email = normalizeAllowlistEmail(rawEmail)

  const [existingAllowlist, existingUser] = await Promise.all([
    prisma.authorizedEmail.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true, status: true },
    }),
    prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true },
    }),
  ])

  if (existingAllowlist) {
    const message = existingAllowlist.status === 'REVOKED'
      ? 'This email already exists in the allowlist as revoked; use restore instead'
      : 'This email address is already authorized in the allowlist'
    throw new AppError(message, 409)
  }

  if (existingUser) {
    throw new AppError('An account with this email is already registered and cannot be newly allowlisted', 409)
  }

  try {
    const created = await prisma.authorizedEmail.create({
      data: {
        email,
        assignedRole: role,
        status: 'ACTIVE',
        grantedById: adminId,
      },
      include: allowlistInclude,
    })
    return serializeAllowlistEntry(created)
  } catch (error) {
    if (error.code === 'P2002') {
      throw new AppError('This email address is already authorized in the allowlist', 409)
    }
    throw error
  }
}

export async function revokeAllowlistAccess({ id, adminId }) {
  const record = await prisma.authorizedEmail.findUnique({
    where: { id },
    select: { id: true, status: true, registeredUserId: true },
  })
  if (!record) {
    throw new AppError('Authorized email record not found', 404)
  }
  if (record.registeredUserId) {
    throw new AppError(
      'Cannot revoke registration authorization after the user has already registered; existing registered accounts are protected',
      409,
    )
  }
  if (record.status === 'REVOKED') {
    throw new AppError('Email authorization is already revoked', 409)
  }

  const updated = await prisma.authorizedEmail.update({
    where: { id },
    data: {
      status: 'REVOKED',
      revokedAt: new Date(),
      revokedById: adminId,
    },
    include: allowlistInclude,
  })
  return serializeAllowlistEntry(updated)
}

export async function restoreAllowlistAccess({ id, adminId }) {
  const record = await prisma.authorizedEmail.findUnique({
    where: { id },
    select: { id: true, status: true, registeredUserId: true },
  })
  if (!record) {
    throw new AppError('Authorized email record not found', 404)
  }
  if (record.registeredUserId) {
    throw new AppError('This allowlist record has already been used for registration', 409)
  }
  if (record.status === 'ACTIVE') {
    throw new AppError('Email authorization is already active', 409)
  }

  const updated = await prisma.authorizedEmail.update({
    where: { id },
    data: {
      status: 'ACTIVE',
      restoredAt: new Date(),
      restoredById: adminId,
      revokedAt: null,
      revokedById: null,
    },
    include: allowlistInclude,
  })
  return serializeAllowlistEntry(updated)
}

export async function updateAllowlistAssignedRole({ id, role }) {
  if (!ALLOWED_ALLOWLIST_ROLES.includes(role)) {
    throw new AppError('Assigned role must be STUDENT or ALUMNI', 400)
  }

  const record = await prisma.authorizedEmail.findUnique({
    where: { id },
    select: { id: true, registeredUserId: true },
  })
  if (!record) {
    throw new AppError('Authorized email record not found', 404)
  }
  if (record.registeredUserId) {
    throw new AppError('Cannot change assigned role after the user has already registered', 409)
  }

  const updated = await prisma.authorizedEmail.update({
    where: { id },
    data: { assignedRole: role },
    include: allowlistInclude,
  })
  return serializeAllowlistEntry(updated)
}
