import { PostCategory } from '@prisma/client'
import { prisma } from '../config/database.js'
import { AppError } from '../utils/AppError.js'

const validPostCategories = new Set(Object.values(PostCategory))

const postInclude = {
  author: { select: { id: true, name: true, role: true, headline: true, department: true, graduationYear: true, profileImageUrl: true, alumniVerified: true } },
  media: { select: { id: true, url: true, type: true } },
  _count: { select: { likes: true, comments: true } },
  likes: { select: { userId: true } },
}

export async function listPosts(req, res) {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1)
  const limit = Math.min(30, Math.max(1, Number.parseInt(req.query.limit, 10) || 15))
  const rawCategory = req.validated?.query?.category ?? req.query.category
  const category = typeof rawCategory === 'string' && rawCategory.trim() === '' ? undefined : rawCategory
  if (category !== undefined && !validPostCategories.has(category)) {
    throw new AppError('Invalid post category', 400)
  }
  const where = { ...(category ? { category } : {}), isModerated: false }
  const [items, total] = await Promise.all([
    prisma.post.findMany({ where, include: { ...postInclude, savedBy: { where: { userId: req.user.sub }, select: { id: true } } }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
    prisma.post.count({ where }),
  ])
  res.json({ data: items.map((post) => ({ ...post, likedByMe: post.likes.some((like) => like.userId === req.user.sub), savedByMe: post.savedBy.length > 0, likes: undefined, savedBy: undefined })), pagination: { page, limit, total, pages: Math.ceil(total / limit) } })
}

export async function createPost(req, res) {
  const user = await prisma.user.findUnique({ where: { id: req.user.sub }, select: { role: true, canPublish: true, alumniVerified: true } })
  if (!user) throw new AppError('Authentication required', 401)
  if (user.role === 'STUDENT' && !user.canPublish) throw new AppError('Posting access must be approved by college staff', 403)
  if (user.role === 'ALUMNI' && !user.alumniVerified) throw new AppError('Alumni verification is required before publishing', 403)
  const post = await prisma.post.create({ data: { authorId: req.user.sub, category: req.validated.body.category, title: req.validated.body.title || null, body: req.validated.body.body }, include: postInclude })
  res.status(201).json({ data: { ...post, likedByMe: false, likes: undefined } })
}

export async function addComment(req, res) {
  const post = await prisma.post.findUnique({ where: { id: req.params.postId }, select: { id: true, authorId: true, isModerated: true } })
  if (!post || post.isModerated) throw new AppError('Post not found', 404)
  const comment = await prisma.comment.create({ data: { postId: post.id, authorId: req.user.sub, body: req.validated.body.body }, include: { author: { select: { id: true, name: true, role: true, profileImageUrl: true } } } })
  if (post.authorId !== req.user.sub) await prisma.notification.create({ data: { recipientId: post.authorId, actorId: req.user.sub, type: 'POST_INTERACTION', message: 'commented on your post' } })
  res.status(201).json({ data: comment })
}

export async function listComments(req, res) {
  const post = await prisma.post.findUnique({ where: { id: req.params.postId }, select: { id: true, authorId: true, isModerated: true } })
  if (!post || post.isModerated) throw new AppError('Post not found', 404)
  const comments = await prisma.comment.findMany({ where: { postId: post.id }, include: { author: { select: { id: true, name: true, role: true, profileImageUrl: true } } }, orderBy: { createdAt: 'asc' }, take: 100 })
  res.json({ data: comments })
}

export async function deletePost(req, res) {
  const post = await prisma.post.findUnique({ where: { id: req.params.postId }, select: { id: true, authorId: true } })
  if (!post) throw new AppError('Post not found', 404)
  if (post.authorId !== req.user.sub && !['STAFF', 'ADMIN'].includes(req.user.role)) throw new AppError('You cannot delete this post', 403)
  await prisma.post.delete({ where: { id: post.id } })
  res.status(204).end()
}

export async function toggleLike(req, res) {
  const post = await prisma.post.findUnique({ where: { id: req.params.postId }, select: { id: true, authorId: true, isModerated: true } })
  if (!post || post.isModerated) throw new AppError('Post not found', 404)
  const where = { postId_userId: { postId: post.id, userId: req.user.sub } }
  const existing = await prisma.like.findUnique({ where })
  if (existing) {
    await prisma.like.deleteMany({ where: { postId: post.id, userId: req.user.sub } })
    return res.json({ data: { liked: false } })
  }
  try {
    await prisma.$transaction(async (tx) => {
      await tx.like.create({ data: { postId: post.id, userId: req.user.sub } })
      if (post.authorId !== req.user.sub) {
        await tx.notification.create({ data: { recipientId: post.authorId, actorId: req.user.sub, type: 'POST_INTERACTION', message: 'liked your post' } })
      }
    })
  } catch (error) {
    if (error.code !== 'P2002') throw error
  }
  res.json({ data: { liked: true } })
}

export async function toggleSave(req, res) {
  const post = await prisma.post.findUnique({ where: { id: req.params.postId }, select: { id: true, isModerated: true } })
  if (!post || post.isModerated) throw new AppError('Post not found', 404)
  const where = { postId_userId: { postId: post.id, userId: req.user.sub } }
  const existing = await prisma.savedPost.findUnique({ where })
  if (existing) {
    await prisma.savedPost.delete({ where: { id: existing.id } })
    return res.json({ data: { saved: false } })
  }
  try { await prisma.savedPost.create({ data: { postId: post.id, userId: req.user.sub } }) } catch (error) { if (error.code !== 'P2002') throw error }
  res.json({ data: { saved: true } })
}

export async function listSavedPosts(req, res) {
  const items = await prisma.savedPost.findMany({ where: { userId: req.user.sub }, include: { post: { include: postInclude } }, orderBy: { createdAt: 'desc' }, take: 50 })
  res.json({ data: items.map(({ post, ...saved }) => ({ ...saved, post: { ...post, likedByMe: post.likes.some((like) => like.userId === req.user.sub), likes: undefined } })) })
}

export async function reportPost(req, res) {
  const post = await prisma.post.findUnique({ where: { id: req.params.postId }, select: { id: true } })
  if (!post) throw new AppError('Post not found', 404)
  const report = await prisma.report.create({ data: { authorId: req.user.sub, postId: post.id, reason: req.validated.body.reason } })
  res.status(201).json({ data: { id: report.id, status: report.status } })
}

export async function reviewReport(req, res) {
  const report = await prisma.report.findUnique({ where: { id: req.params.reportId } })
  if (!report) throw new AppError('Report not found', 404)
  const status = req.validated.body.status
  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.report.update({ where: { id: report.id }, data: { status, reviewerId: req.user.sub, reviewNote: req.validated.body.reviewNote || null } })
    if (status === 'RESOLVED' && report.postId) await tx.post.update({ where: { id: report.postId }, data: { isModerated: true, moderatedAt: new Date() } })
    return result
  })
  res.json({ data: { id: updated.id, status: updated.status } })
}

export async function createPermissionRequest(req, res) {
  const existing = await prisma.permissionRequest.findFirst({ where: { studentId: req.user.sub, status: { in: ['PENDING', 'APPROVED'] } } })
  if (existing?.status === 'PENDING') throw new AppError('You already have a pending request', 409)
  if (existing?.status === 'APPROVED') throw new AppError('Posting access is already enabled', 409)
  const request = await prisma.permissionRequest.create({ data: { studentId: req.user.sub, reason: req.validated.body.reason } })
  const staff = await prisma.user.findMany({ where: { role: { in: ['STAFF', 'ADMIN'] } }, select: { id: true } })
  if (staff.length) await prisma.notification.createMany({ data: staff.map(({ id }) => ({ recipientId: id, actorId: req.user.sub, type: 'PERMISSION_REQUEST', message: 'requested permission to publish' })) })
  res.status(201).json({ data: request })
}

export async function reviewPermissionRequest(req, res) {
  const request = await prisma.permissionRequest.findUnique({ where: { id: req.params.requestId } })
  if (!request || request.status !== 'PENDING') throw new AppError('Pending request not found', 404)
  const decision = req.validated.body.status
  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.permissionRequest.update({ where: { id: request.id }, data: { status: decision, reviewerId: req.user.sub, reviewNote: req.validated.body.reviewNote || null, reviewedAt: new Date() } })
    await tx.user.update({ where: { id: request.studentId }, data: { canPublish: decision === 'APPROVED' } })
    return result
  })
  await prisma.notification.create({ data: { recipientId: request.studentId, actorId: req.user.sub, type: 'PERMISSION_UPDATE', message: decision === 'APPROVED' ? 'approved your publishing request' : 'reviewed your publishing request' } })
  res.json({ data: updated })
}
