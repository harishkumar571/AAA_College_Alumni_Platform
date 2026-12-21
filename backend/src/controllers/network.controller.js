import { prisma } from '../config/database.js'
import { AppError } from '../utils/AppError.js'
import { rankMembersByQuery } from '../utils/fuzzySearch.js'

const MEMBER_ROLES = ['STUDENT', 'ALUMNI', 'STAFF']

async function assertAcceptedConnection(firstId, secondId) {
  if (firstId === secondId) {
    throw new AppError('You cannot start a conversation with yourself', 400)
  }
  const [sender, recipient, connection] = await Promise.all([
    prisma.user.findUnique({ where: { id: firstId }, select: { id: true, role: true, accountStatus: true } }),
    prisma.user.findUnique({
      where: { id: secondId },
      select: { id: true, name: true, role: true, alumniVerified: true, headline: true, department: true, profileImageUrl: true, accountStatus: true },
    }),
    prisma.connection.findFirst({
      where: {
        status: 'ACCEPTED',
        OR: [
          { senderId: firstId, recipientId: secondId },
          { senderId: secondId, recipientId: firstId },
        ],
      },
      select: { id: true },
    }),
  ])

  if (!sender || sender.accountStatus !== 'ACTIVE') {
    throw new AppError('Your account is not active', 403)
  }
  if (!MEMBER_ROLES.includes(sender.role)) {
    throw new AppError('Private messaging is limited to active student, alumni, and staff members', 403)
  }
  if (!recipient || recipient.accountStatus !== 'ACTIVE' || !MEMBER_ROLES.includes(recipient.role)) {
    throw new AppError('Member conversation unavailable', 404)
  }
  if (!connection) {
    throw new AppError('Messaging is available after a connection request is accepted', 403)
  }
  return recipient
}

export async function listMembers(req, res) {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1)
  const limit = Math.min(30, Math.max(1, Number.parseInt(req.query.limit, 10) || 12))
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 80) : ''
  const requestedRole = typeof req.query.role === 'string' ? req.query.role.toUpperCase() : ''
  const roleFilter = MEMBER_ROLES.includes(requestedRole) ? requestedRole : { in: MEMBER_ROLES }

  const where = {
    accountStatus: 'ACTIVE',
    role: roleFilter,
  }

  const memberSelect = {
    id: true,
    name: true,
    role: true,
    alumniVerified: true,
    headline: true,
    department: true,
    graduationYear: true,
    location: true,
    company: true,
    jobTitle: true,
    profileImageUrl: true,
  }

  if (search) {
    const candidates = await prisma.user.findMany({
      where,
      select: memberSelect,
      orderBy: [{ name: 'asc' }, { createdAt: 'desc' }],
      take: 500,
    })
    const ranked = rankMembersByQuery(candidates, search)
    const total = ranked.length
    const paged = ranked.slice((page - 1) * limit, page * limit)
    return res.json({ data: paged, pagination: { page, limit, total, pages: Math.ceil(total / limit) } })
  }

  const [items, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: memberSelect,
      orderBy: [{ name: 'asc' }, { createdAt: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.user.count({ where }),
  ])

  res.json({ data: items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } })
}

export async function listConnections(req, res) {
  const status = req.query.status && ['PENDING', 'ACCEPTED', 'REJECTED'].includes(req.query.status) ? req.query.status : 'ACCEPTED'
  const rows = await prisma.connection.findMany({
    where: {
      status,
      OR: [
        { senderId: req.user.sub, recipient: { accountStatus: 'ACTIVE' } },
        { recipientId: req.user.sub, sender: { accountStatus: 'ACTIVE' } },
      ],
    },
    include: {
      sender: { select: { id: true, name: true, role: true, headline: true, profileImageUrl: true, alumniVerified: true } },
      recipient: { select: { id: true, name: true, role: true, headline: true, profileImageUrl: true, alumniVerified: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  })
  res.json({ data: rows.map((item) => ({ ...item, peer: item.senderId === req.user.sub ? item.recipient : item.sender })) })
}

export async function requestConnection(req, res) {
  const recipientId = req.params.userId
  if (recipientId === req.user.sub) throw new AppError('You cannot connect with yourself', 400)
  const [sender, recipient, existing] = await Promise.all([
    prisma.user.findUnique({ where: { id: req.user.sub }, select: { id: true, role: true, accountStatus: true } }),
    prisma.user.findUnique({ where: { id: recipientId }, select: { id: true, role: true, accountStatus: true } }),
    prisma.connection.findFirst({ where: { OR: [{ senderId: req.user.sub, recipientId }, { senderId: recipientId, recipientId: req.user.sub }] } }),
  ])
  if (!sender || sender.accountStatus !== 'ACTIVE' || !MEMBER_ROLES.includes(sender.role)) {
    throw new AppError('Connection requests are limited to active student, alumni, and staff members', 403)
  }
  if (!recipient || recipient.accountStatus !== 'ACTIVE' || !MEMBER_ROLES.includes(recipient.role)) {
    throw new AppError('Member not found', 404)
  }
  if (existing?.status === 'ACCEPTED') throw new AppError('You are already connected', 409)
  if (existing?.status === 'PENDING') throw new AppError('A connection request already exists', 409)
  const connection = existing?.senderId === req.user.sub
    ? await prisma.connection.update({ where: { id: existing.id }, data: { status: 'PENDING', message: req.validated.body.message || null } })
    : await prisma.connection.create({ data: { senderId: req.user.sub, recipientId, message: req.validated.body.message || null } })
  await prisma.notification.create({ data: { recipientId, actorId: req.user.sub, type: 'CONNECTION_REQUEST', message: 'sent you a connection request' } })
  res.status(201).json({ data: connection })
}

export async function respondToConnection(req, res) {
  const connection = await prisma.connection.findUnique({ where: { id: req.params.requestId } })
  if (!connection || connection.recipientId !== req.user.sub || connection.status !== 'PENDING') throw new AppError('Pending connection request not found', 404)
  const status = req.validated.body.status
  const updated = await prisma.connection.update({ where: { id: connection.id }, data: { status } })
  await prisma.notification.create({ data: { recipientId: connection.senderId, actorId: req.user.sub, type: 'CONNECTION_REQUEST', message: status === 'ACCEPTED' ? 'accepted your connection request' : 'responded to your connection request' } })
  res.json({ data: updated })
}

export async function listMentors(req, res) {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 80) : ''
  const users = await prisma.user.findMany({ where: { role: 'ALUMNI', accountStatus: 'ACTIVE', ...(search ? { OR: [{ name: { contains: search, mode: 'insensitive' } }, { headline: { contains: search, mode: 'insensitive' } }, { company: { contains: search, mode: 'insensitive' } }] } : {}) }, select: { id: true, name: true, role: true, alumniVerified: true, headline: true, department: true, graduationYear: true, company: true, jobTitle: true, profileImageUrl: true }, orderBy: [{ graduationYear: 'desc' }, { name: 'asc' }], take: 40 })
  res.json({ data: users })
}

export async function requestMentorship(req, res) {
  const mentorId = req.params.userId
  if (mentorId === req.user.sub) throw new AppError('You cannot request mentorship from yourself', 400)
  const mentor = await prisma.user.findUnique({ where: { id: mentorId }, select: { id: true, role: true, accountStatus: true } })
  if (!mentor || mentor.accountStatus !== 'ACTIVE' || mentor.role !== 'ALUMNI') throw new AppError('Alumni mentor not found', 404)
  const existing = await prisma.mentorshipRequest.findUnique({ where: { menteeId_mentorId: { menteeId: req.user.sub, mentorId } } })
  if (existing && ['PENDING', 'ACCEPTED'].includes(existing.status)) throw new AppError('A mentorship request already exists', 409)
  const request = existing
    ? await prisma.mentorshipRequest.update({ where: { id: existing.id }, data: { message: req.validated.body.message, status: 'PENDING' } })
    : await prisma.mentorshipRequest.create({ data: { menteeId: req.user.sub, mentorId, message: req.validated.body.message } })
  await prisma.notification.create({ data: { recipientId: mentorId, actorId: req.user.sub, type: 'MENTORSHIP_UPDATE', message: 'sent you a mentorship request' } })
  res.status(201).json({ data: request })
}

export async function listMentorshipRequests(req, res) {
  const rows = await prisma.mentorshipRequest.findMany({ where: { OR: [{ menteeId: req.user.sub }, { mentorId: req.user.sub }] }, include: { mentee: { select: { id: true, name: true, role: true, profileImageUrl: true } }, mentor: { select: { id: true, name: true, role: true, headline: true, profileImageUrl: true } } }, orderBy: { createdAt: 'desc' }, take: 100 })
  res.json({ data: rows })
}

export async function respondToMentorship(req, res) {
  const request = await prisma.mentorshipRequest.findUnique({ where: { id: req.params.requestId } })
  if (!request || request.mentorId !== req.user.sub || request.status !== 'PENDING') throw new AppError('Pending mentorship request not found', 404)
  const updated = await prisma.mentorshipRequest.update({ where: { id: request.id }, data: { status: req.validated.body.status } })
  await prisma.notification.create({ data: { recipientId: request.menteeId, actorId: req.user.sub, type: 'MENTORSHIP_UPDATE', message: `${req.validated.body.status.toLowerCase()} your mentorship request` } })
  res.json({ data: updated })
}

export async function listConversations(req, res) {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : ''
  const [connections, messages] = await Promise.all([
    prisma.connection.findMany({
      where: {
        status: 'ACCEPTED',
        OR: [
          { senderId: req.user.sub, recipient: { accountStatus: 'ACTIVE' } },
          { recipientId: req.user.sub, sender: { accountStatus: 'ACTIVE' } },
        ],
      },
      include: {
        sender: { select: { id: true, name: true, role: true, headline: true, department: true, profileImageUrl: true } },
        recipient: { select: { id: true, name: true, role: true, headline: true, department: true, profileImageUrl: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    }),
    prisma.message.findMany({
      where: {
        OR: [
          { senderId: req.user.sub, recipient: { accountStatus: 'ACTIVE' } },
          { recipientId: req.user.sub, sender: { accountStatus: 'ACTIVE' } },
        ],
      },
      include: {
        sender: { select: { id: true, name: true, role: true, headline: true, department: true, profileImageUrl: true } },
        recipient: { select: { id: true, name: true, role: true, headline: true, department: true, profileImageUrl: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    }),
  ])

  const conversations = new Map()
  for (const conn of connections) {
    const peer = conn.senderId === req.user.sub ? conn.recipient : conn.sender
    conversations.set(peer.id, {
      peer,
      lastMessage: null,
      unread: 0,
      sortTime: conn.updatedAt.getTime(),
    })
  }

  let unreadTotal = 0
  for (const message of messages) {
    const peer = message.senderId === req.user.sub ? message.recipient : message.sender
    if (!conversations.has(peer.id)) {
      conversations.set(peer.id, {
        peer,
        lastMessage: message,
        unread: 0,
        sortTime: message.createdAt.getTime(),
      })
    } else if (!conversations.get(peer.id).lastMessage) {
      conversations.get(peer.id).lastMessage = message
      conversations.get(peer.id).sortTime = message.createdAt.getTime()
    }
    if (message.recipientId === req.user.sub && !message.readAt) {
      conversations.get(peer.id).unread += 1
      unreadTotal += 1
    }
  }

  let items = [...conversations.values()]
    .sort((a, b) => b.sortTime - a.sortTime)
    .map(({ sortTime: _sortTime, ...entry }) => entry)

  if (search) {
    items = items.filter(
      ({ peer, lastMessage }) =>
        peer.name.toLowerCase().includes(search) ||
        (peer.headline && peer.headline.toLowerCase().includes(search)) ||
        (lastMessage?.body && lastMessage.body.toLowerCase().includes(search)),
    )
  }

  res.json({ data: items, unreadTotal })
}

export async function getUnreadMessageCount(req, res) {
  const unread = await prisma.message.count({
    where: {
      recipientId: req.user.sub,
      readAt: null,
      sender: { accountStatus: 'ACTIVE' },
    },
  })
  res.json({ data: { unread } })
}

export async function listMessages(req, res) {
  const peerId = req.params.userId
  const peer = await assertAcceptedConnection(req.user.sub, peerId)
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 40))
  const before = typeof req.query.before === 'string' && !Number.isNaN(Date.parse(req.query.before))
    ? new Date(req.query.before)
    : null

  await prisma.message.updateMany({
    where: { senderId: peerId, recipientId: req.user.sub, readAt: null },
    data: { readAt: new Date() },
  })

  const rows = await prisma.message.findMany({
    where: {
      OR: [
        { senderId: req.user.sub, recipientId: peerId },
        { senderId: peerId, recipientId: req.user.sub },
      ],
      ...(before ? { createdAt: { lt: before } } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: limit + 1,
  })

  const hasMore = rows.length > limit
  const pageItems = (hasMore ? rows.slice(0, limit) : rows).reverse()
  res.json({ data: pageItems, peer, hasMore })
}

export async function sendMessage(req, res) {
  const recipientId = req.validated.body.recipientId
  await assertAcceptedConnection(req.user.sub, recipientId)
  const message = await prisma.message.create({ data: { senderId: req.user.sub, recipientId, body: req.validated.body.body } })
  await prisma.notification.create({ data: { recipientId, actorId: req.user.sub, type: 'MESSAGE', message: 'sent you a message' } })
  res.status(201).json({ data: message })
}
