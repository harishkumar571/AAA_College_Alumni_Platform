import { prisma } from '../config/database.js'
import { serializePostMedia } from '../services/media.service.js'
import { AppError } from '../utils/AppError.js'
import { buildUserFilterWhere, getAvailableFilterOptions, parseListQueryParam } from '../utils/filterHelpers.js'
import { rankMembersByQuery, rankPostsByQuery } from '../utils/fuzzySearch.js'
import { buildPostVisibilityWhere, canUserViewPost } from '../utils/postVisibility.js'
import { postInclude, serializePost } from './posts.controller.js'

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

const memberListSelect = {
  id: true,
  name: true,
  role: true,
  alumniVerified: true,
  headline: true,
  department: true,
  workingField: true,
  skills: true,
  graduationYear: true,
  location: true,
  company: true,
  jobTitle: true,
  profileImageUrl: true,
}

export async function getFilterOptions(req, res) {
  const requestedRole = typeof req.query.role === 'string' ? req.query.role.toUpperCase() : ''
  const roleFilter = MEMBER_ROLES.includes(requestedRole) ? requestedRole : undefined
  const options = await getAvailableFilterOptions({ role: roleFilter })
  res.json({ data: options })
}

export async function listMembers(req, res) {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1)
  const limit = Math.min(30, Math.max(1, Number.parseInt(req.query.limit, 10) || 12))
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 80) : ''
  const requestedRole = typeof req.query.role === 'string' ? req.query.role.toUpperCase() : ''
  const roleFilter = MEMBER_ROLES.includes(requestedRole) ? requestedRole : { in: MEMBER_ROLES }
  const departments = parseListQueryParam(req.query.departments)
  const workingFields = parseListQueryParam(req.query.workingFields)
  const filterWhere = buildUserFilterWhere(departments, workingFields)

  const where = {
    accountStatus: 'ACTIVE',
    role: roleFilter,
    ...filterWhere,
  }

  if (search) {
    const candidates = await prisma.user.findMany({
      where,
      select: memberListSelect,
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
      select: memberListSelect,
      orderBy: [{ name: 'asc' }, { createdAt: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.user.count({ where }),
  ])

  res.json({ data: items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } })
}

export async function globalSearch(req, res) {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 80) : ''
  const limit = Math.min(20, Math.max(1, Number.parseInt(req.query.limit, 10) || 6))
  const departments = parseListQueryParam(req.query.departments)
  const workingFields = parseListQueryParam(req.query.workingFields)
  const filterWhere = buildUserFilterWhere(departments, workingFields)

  if (!search && departments.length === 0 && workingFields.length === 0) {
    return res.json({ data: { members: [], posts: [] } })
  }

  const [candidateMembers, candidatePosts] = await Promise.all([
    prisma.user.findMany({
      where: {
        accountStatus: 'ACTIVE',
        role: { in: MEMBER_ROLES },
        ...filterWhere,
      },
      select: memberListSelect,
      orderBy: [{ name: 'asc' }, { createdAt: 'desc' }],
      take: 500,
    }),
    prisma.post.findMany({
      where: {
        isModerated: false,
        ...buildPostVisibilityWhere(req.user),
        author: {
          accountStatus: 'ACTIVE',
          ...filterWhere,
        },
      },
      include: {
        ...postInclude,
        savedBy: { where: { userId: req.user.sub }, select: { id: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 250,
    }),
  ])

  const rankedMembers = search ? rankMembersByQuery(candidateMembers, search) : candidateMembers
  const rankedPosts = search ? rankPostsByQuery(candidatePosts, search) : candidatePosts

  res.json({
    data: {
      members: rankedMembers.slice(0, limit),
      posts: rankedPosts.slice(0, limit).map((post) => serializePost(post, req.user.sub)),
      totals: {
        members: rankedMembers.length,
        posts: rankedPosts.length,
      },
    },
  })
}

export async function listConnections(req, res) {
  const status = req.query.status && ['PENDING', 'ACCEPTED', 'REJECTED'].includes(req.query.status) ? req.query.status : 'ACCEPTED'
  const direction = req.query.direction && ['incoming', 'outgoing', 'all'].includes(req.query.direction) ? req.query.direction : 'all'
  const directionFilter =
    direction === 'incoming'
      ? [{ recipientId: req.user.sub, sender: { accountStatus: 'ACTIVE' } }]
      : direction === 'outgoing'
        ? [{ senderId: req.user.sub, recipient: { accountStatus: 'ACTIVE' } }]
        : [
            { senderId: req.user.sub, recipient: { accountStatus: 'ACTIVE' } },
            { recipientId: req.user.sub, sender: { accountStatus: 'ACTIVE' } },
          ]

  const rows = await prisma.connection.findMany({
    where: {
      status,
      OR: directionFilter,
    },
    include: {
      sender: { select: { id: true, name: true, role: true, headline: true, department: true, graduationYear: true, profileImageUrl: true, alumniVerified: true } },
      recipient: { select: { id: true, name: true, role: true, headline: true, department: true, graduationYear: true, profileImageUrl: true, alumniVerified: true } },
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

  let connection
  if (existing?.senderId === req.user.sub) {
    connection = await prisma.connection.update({ where: { id: existing.id }, data: { status: 'PENDING', message: req.validated.body.message || null } })
  } else {
    connection = await prisma.$transaction(async (tx) => {
      if (existing) {
        await tx.connection.delete({ where: { id: existing.id } })
      }
      return tx.connection.create({ data: { senderId: req.user.sub, recipientId, message: req.validated.body.message || null } })
    })
  }
  await prisma.notification.create({ data: { recipientId, actorId: req.user.sub, type: 'CONNECTION_REQUEST', message: 'sent you a connection request' } })
  res.status(201).json({ data: connection })
}

export async function cancelConnectionRequest(req, res) {
  const recipientId = req.params.userId
  if (recipientId === req.user.sub) throw new AppError('Invalid connection target', 400)
  const existing = await prisma.connection.findUnique({
    where: { senderId_recipientId: { senderId: req.user.sub, recipientId } },
    select: { id: true, status: true, senderId: true },
  })
  if (!existing || existing.status !== 'PENDING' || existing.senderId !== req.user.sub) {
    throw new AppError('Pending connection request not found', 404)
  }

  await prisma.$transaction(async (tx) => {
    await tx.connection.delete({ where: { id: existing.id } })
    await tx.notification.deleteMany({
      where: {
        recipientId,
        actorId: req.user.sub,
        type: 'CONNECTION_REQUEST',
        message: 'sent you a connection request',
      },
    })
  })

  res.json({ data: { cancelled: true, peerId: recipientId } })
}

export async function removeConnection(req, res) {
  const peerId = req.params.userId
  if (peerId === req.user.sub) throw new AppError('Invalid connection target', 400)
  const existing = await prisma.connection.findFirst({
    where: {
      status: 'ACCEPTED',
      OR: [
        { senderId: req.user.sub, recipientId: peerId },
        { senderId: peerId, recipientId: req.user.sub },
      ],
    },
    select: { id: true },
  })
  if (!existing) {
    throw new AppError('Active connection not found', 404)
  }

  await prisma.connection.delete({ where: { id: existing.id } })
  res.json({ data: { removed: true, peerId } })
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

const sharedPostSelect = {
  id: true,
  authorId: true,
  title: true,
  body: true,
  category: true,
  visibleToRoles: true,
  createdAt: true,
  isModerated: true,
  author: {
    select: {
      id: true,
      name: true,
      role: true,
      headline: true,
      profileImageUrl: true,
      accountStatus: true,
    },
  },
  media: {
    orderBy: { displayOrder: 'asc' },
    take: 1,
    select: {
      id: true,
      type: true,
      url: true,
      publicId: true,
      deliveryType: true,
    },
  },
}

function serializeSharedPostForMessage(sharedPostId, sharedPost, sharedPostSnapshot, viewer) {
  if (!sharedPostId && !sharedPostSnapshot) return null
  if (!canUserViewPost(sharedPost, viewer)) {
    return {
      id: sharedPostSnapshot?.postId || sharedPostId || null,
      available: false,
      reason: 'This post is not visible to you or is no longer available.',
    }
  }
  const firstMedia = sharedPost.media?.[0] ? serializePostMedia(sharedPost.media[0]) : null
  const thumbnailUrl = firstMedia
    ? firstMedia.type === 'VIDEO'
      ? firstMedia.posterUrl || null
      : firstMedia.url
    : null
  return {
    id: sharedPost.id,
    available: true,
    title: sharedPost.title,
    bodyPreview: (sharedPost.body || '').slice(0, 180),
    category: sharedPost.category,
    createdAt: sharedPost.createdAt,
    author: {
      id: sharedPost.author.id,
      name: sharedPost.author.name,
      role: sharedPost.author.role,
      headline: sharedPost.author.headline,
      profileImageUrl: sharedPost.author.profileImageUrl,
    },
    thumbnailUrl,
    mediaType: firstMedia?.type || null,
  }
}

function serializeMessage(message, viewer) {
  const { sharedPost, sharedPostSnapshot, ...rest } = message
  return {
    ...rest,
    sharedPost: serializeSharedPostForMessage(rest.sharedPostId, sharedPost, sharedPostSnapshot, viewer),
  }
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
        sharedPost: { select: sharedPostSelect },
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
  for (const rawMessage of messages) {
    const message = serializeMessage(rawMessage, req.user)
    const peer = message.senderId === req.user.sub ? message.recipient : message.sender
    if (!conversations.has(peer.id)) {
      conversations.set(peer.id, {
        peer,
        lastMessage: message,
        unread: 0,
        sortTime: new Date(message.createdAt).getTime(),
      })
    } else if (!conversations.get(peer.id).lastMessage) {
      conversations.get(peer.id).lastMessage = message
      conversations.get(peer.id).sortTime = new Date(message.createdAt).getTime()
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
        (lastMessage?.body && lastMessage.body.toLowerCase().includes(search)) ||
        (lastMessage?.sharedPost?.title && lastMessage.sharedPost.title.toLowerCase().includes(search)),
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
    include: {
      sharedPost: { select: sharedPostSelect },
    },
    orderBy: { createdAt: 'desc' },
    take: limit + 1,
  })

  const hasMore = rows.length > limit
  const pageItems = (hasMore ? rows.slice(0, limit) : rows).reverse().map((row) => serializeMessage(row, req.user))
  res.json({ data: pageItems, peer, hasMore })
}

export async function sendMessage(req, res) {
  const recipientId = req.validated.body.recipientId
  await assertAcceptedConnection(req.user.sub, recipientId)
  const message = await prisma.message.create({
    data: { senderId: req.user.sub, recipientId, body: req.validated.body.body },
    include: { sharedPost: { select: sharedPostSelect } },
  })
  await prisma.notification.create({ data: { recipientId, actorId: req.user.sub, type: 'MESSAGE', message: 'sent you a message' } })
  res.status(201).json({ data: serializeMessage(message, req.user) })
}

export async function sharePostInMessages(req, res) {
  const { postId, recipientIds, message = '' } = req.validated.body
  const uniqueRecipientIds = [...new Set(recipientIds)]

  const post = await prisma.post.findUnique({
    where: { id: postId },
    select: {
      id: true,
      authorId: true,
      isModerated: true,
      visibleToRoles: true,
      author: { select: { id: true, name: true, accountStatus: true } },
    },
  })

  if (!canUserViewPost(post, req.user)) {
    throw new AppError('This post is no longer available to share', 404)
  }

  for (const recipientId of uniqueRecipientIds) {
    const recipient = await assertAcceptedConnection(req.user.sub, recipientId)
    if (!canUserViewPost(post, { sub: recipient.id, role: recipient.role })) {
      throw new AppError('One or more selected recipients are not in this post’s audience', 403)
    }
  }

  const trimmedNote = typeof message === 'string' ? message.trim() : ''
  const snapshot = { postId: post.id, authorName: post.author.name }

  const created = await prisma.$transaction(async (tx) => {
    const savedMessages = []
    for (const recipientId of uniqueRecipientIds) {
      const msg = await tx.message.create({
        data: {
          senderId: req.user.sub,
          recipientId,
          body: trimmedNote,
          sharedPostId: post.id,
          sharedPostSnapshot: snapshot,
        },
        include: {
          sharedPost: { select: sharedPostSelect },
        },
      })
      savedMessages.push(msg)
      await tx.notification.create({
        data: {
          recipientId,
          actorId: req.user.sub,
          type: 'MESSAGE',
          message: 'shared a post with you',
        },
      })
    }
    return savedMessages
  })

  res.status(201).json({
    data: {
      sentCount: created.length,
      messages: created.map((row) => serializeMessage(row, req.user)),
    },
  })
}
