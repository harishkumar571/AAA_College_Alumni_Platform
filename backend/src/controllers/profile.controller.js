import { prisma } from '../config/database.js'
import { AppError } from '../utils/AppError.js'

const profileSelect = { id: true, name: true, email: true, role: true, alumniVerified: true, canPublish: true, headline: true, bio: true, department: true, graduationYear: true, location: true, company: true, jobTitle: true, website: true, profileImageUrl: true, coverImageUrl: true, createdAt: true }

export async function getProfile(req, res) {
  const user = await prisma.user.findUnique({ where: { id: req.params.userId }, select: profileSelect })
  if (!user || (user.role === 'ALUMNI' && !user.alumniVerified && user.id !== req.user.sub)) throw new AppError('Profile not found', 404)
  const self = user.id === req.user.sub
  const [posts, connections, relationship] = await Promise.all([
    prisma.post.count({ where: { authorId: user.id, isModerated: false } }),
    prisma.connection.count({ where: { status: 'ACCEPTED', OR: [{ senderId: user.id }, { recipientId: user.id }] } }),
    self ? Promise.resolve(null) : prisma.connection.findFirst({ where: { OR: [{ senderId: req.user.sub, recipientId: user.id }, { senderId: user.id, recipientId: req.user.sub }] }, select: { id: true, status: true, senderId: true } }),
  ])
  res.json({ data: { ...user, email: self ? user.email : undefined, canPublish: self ? user.canPublish : undefined, counts: { posts, connections }, relationship } })
}

export async function updateProfile(req, res) {
  const data = req.validated.body
  const user = await prisma.user.update({ where: { id: req.user.sub }, data, select: profileSelect })
  res.json({ data: user })
}
