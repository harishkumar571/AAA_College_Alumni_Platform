import { prisma } from '../config/database.js'

export async function listNotifications(req, res) {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1)
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20))
  const [data, unread] = await Promise.all([
    prisma.notification.findMany({ where: { recipientId: req.user.sub, type: { not: 'MENTORSHIP_UPDATE' } }, include: { actor: { select: { id: true, name: true, role: true, profileImageUrl: true } } }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
    prisma.notification.count({ where: { recipientId: req.user.sub, type: { not: 'MENTORSHIP_UPDATE' }, readAt: null } }),
  ])
  res.json({ data, unread, pagination: { page, limit } })
}

export async function markNotificationRead(req, res) {
  const result = await prisma.notification.updateMany({ where: { id: req.params.notificationId, recipientId: req.user.sub, readAt: null }, data: { readAt: new Date() } })
  res.json({ data: { read: result.count === 1 } })
}

export async function markAllNotificationsRead(req, res) {
  const result = await prisma.notification.updateMany({ where: { recipientId: req.user.sub, readAt: null }, data: { readAt: new Date() } })
  res.json({ data: { updated: result.count } })
}
