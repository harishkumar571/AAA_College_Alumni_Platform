import { prisma } from '../config/database.js'
import { AppError } from '../utils/AppError.js'

async function assertAcceptedConnection(firstId, secondId) {
  const connection = await prisma.connection.findFirst({ where: { status: 'ACCEPTED', OR: [{ senderId: firstId, recipientId: secondId }, { senderId: secondId, recipientId: firstId }] }, select: { id: true } })
  if (!connection) throw new AppError('Messaging is available after a connection request is accepted', 403)
}

export async function listConnections(req, res) {
  const status = req.query.status && ['PENDING', 'ACCEPTED', 'REJECTED'].includes(req.query.status) ? req.query.status : 'ACCEPTED'
  const rows = await prisma.connection.findMany({ where: { status, OR: [{ senderId: req.user.sub }, { recipientId: req.user.sub }] }, include: { sender: { select: { id: true, name: true, role: true, headline: true, profileImageUrl: true, alumniVerified: true } }, recipient: { select: { id: true, name: true, role: true, headline: true, profileImageUrl: true, alumniVerified: true } } }, orderBy: { createdAt: 'desc' }, take: 100 })
  res.json({ data: rows.map((item) => ({ ...item, peer: item.senderId === req.user.sub ? item.recipient : item.sender })) })
}

export async function requestConnection(req, res) {
  const recipientId = req.params.userId
  if (recipientId === req.user.sub) throw new AppError('You cannot connect with yourself', 400)
  const [recipient, existing] = await Promise.all([
    prisma.user.findUnique({ where: { id: recipientId }, select: { id: true, role: true, alumniVerified: true } }),
    prisma.connection.findFirst({ where: { OR: [{ senderId: req.user.sub, recipientId }, { senderId: recipientId, recipientId: req.user.sub }] } }),
  ])
  if (!recipient || (recipient.role === 'ALUMNI' && !recipient.alumniVerified)) throw new AppError('Member not found', 404)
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
  const users = await prisma.user.findMany({ where: { role: 'ALUMNI', alumniVerified: true, ...(search ? { OR: [{ name: { contains: search, mode: 'insensitive' } }, { headline: { contains: search, mode: 'insensitive' } }, { company: { contains: search, mode: 'insensitive' } }] } : {}) }, select: { id: true, name: true, headline: true, department: true, graduationYear: true, company: true, jobTitle: true, profileImageUrl: true }, orderBy: [{ graduationYear: 'desc' }, { name: 'asc' }], take: 40 })
  res.json({ data: users })
}

export async function requestMentorship(req, res) {
  const mentorId = req.params.userId
  if (mentorId === req.user.sub) throw new AppError('You cannot request mentorship from yourself', 400)
  const mentor = await prisma.user.findUnique({ where: { id: mentorId }, select: { id: true, role: true, alumniVerified: true } })
  if (!mentor || mentor.role !== 'ALUMNI' || !mentor.alumniVerified) throw new AppError('Verified alumni mentor not found', 404)
  const existing = await prisma.mentorshipRequest.findUnique({ where: { menteeId_mentorId: { menteeId: req.user.sub, mentorId } } })
  if (existing && ['PENDING', 'ACCEPTED'].includes(existing.status)) throw new AppError('A mentorship request already exists', 409)
  const request = existing
    ? await prisma.mentorshipRequest.update({ where: { id: existing.id }, data: { message: req.validated.body.message, status: 'PENDING' } })
    : await prisma.mentorshipRequest.create({ data: { menteeId: req.user.sub, mentorId, message: req.validated.body.message } })
  await prisma.notification.create({ data: { recipientId: mentorId, actorId: req.user.sub, type: 'MENTORSHIP_UPDATE', message: 'sent you a mentorship request' } })
  res.status(201).json({ data: request })
}

export async function listMentorshipRequests(req, res) {
  const rows = await prisma.mentorshipRequest.findMany({ where: { OR: [{ menteeId: req.user.sub }, { mentorId: req.user.sub }] }, include: { mentee: { select: { id: true, name: true, profileImageUrl: true } }, mentor: { select: { id: true, name: true, headline: true, profileImageUrl: true } } }, orderBy: { createdAt: 'desc' }, take: 100 })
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
  const messages = await prisma.message.findMany({ where: { OR: [{ senderId: req.user.sub }, { recipientId: req.user.sub }] }, include: { sender: { select: { id: true, name: true, profileImageUrl: true } }, recipient: { select: { id: true, name: true, profileImageUrl: true } } }, orderBy: { createdAt: 'desc' }, take: 500 })
  const conversations = new Map()
  for (const message of messages) {
    const peer = message.senderId === req.user.sub ? message.recipient : message.sender
    if (!conversations.has(peer.id)) conversations.set(peer.id, { peer, lastMessage: message, unread: 0 })
    if (message.recipientId === req.user.sub && !message.readAt) conversations.get(peer.id).unread += 1
  }
  res.json({ data: [...conversations.values()] })
}

export async function listMessages(req, res) {
  const peerId = req.params.userId
  await assertAcceptedConnection(req.user.sub, peerId)
  await prisma.message.updateMany({ where: { senderId: peerId, recipientId: req.user.sub, readAt: null }, data: { readAt: new Date() } })
  const messages = await prisma.message.findMany({ where: { OR: [{ senderId: req.user.sub, recipientId: peerId }, { senderId: peerId, recipientId: req.user.sub }] }, orderBy: { createdAt: 'asc' }, take: 200 })
  res.json({ data: messages })
}

export async function sendMessage(req, res) {
  const recipientId = req.validated.body.recipientId
  await assertAcceptedConnection(req.user.sub, recipientId)
  const message = await prisma.message.create({ data: { senderId: req.user.sub, recipientId, body: req.validated.body.body } })
  await prisma.notification.create({ data: { recipientId, actorId: req.user.sub, type: 'MESSAGE', message: 'sent you a message' } })
  res.status(201).json({ data: message })
}
