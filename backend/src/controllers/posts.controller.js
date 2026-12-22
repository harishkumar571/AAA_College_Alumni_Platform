import { PostCategory, ReactionType } from '@prisma/client'
import { prisma } from '../config/database.js'
import { mediaLimits } from '../config/mediaLimits.js'
import { cleanupCloudinaryAssetsSafely, serializePostMedia } from '../services/media.service.js'
import { AppError } from '../utils/AppError.js'
import {
  buildUserFilterWhere,
  CURATED_CUSTOM_CATEGORIES,
  normalizeCustomCategoryName,
  parseListQueryParam,
} from '../utils/filterHelpers.js'
import { rankPostsByQuery } from '../utils/fuzzySearch.js'
import { buildPostVisibilityWhere, canUserViewPost, normalizeAudienceRoles } from '../utils/postVisibility.js'

const validPostCategories = new Set(Object.values(PostCategory))
const REACTION_ORDER = Object.values(ReactionType)

export const postInclude = {
  author: {
    select: {
      id: true,
      name: true,
      role: true,
      headline: true,
      department: true,
      workingField: true,
      company: true,
      jobTitle: true,
      graduationYear: true,
      profileImageUrl: true,
      alumniVerified: true,
    },
  },
  linkedEvent: {
    select: {
      id: true,
      title: true,
      location: true,
      startsAt: true,
      endsAt: true,
      registrationUrl: true,
      status: true,
    },
  },
  linkedJob: {
    select: {
      id: true,
      title: true,
      company: true,
      location: true,
      employmentType: true,
      applicationUrl: true,
      isInternship: true,
      status: true,
      closesAt: true,
    },
  },
  media: {
    orderBy: { displayOrder: 'asc' },
    select: {
      id: true,
      type: true,
      url: true,
      publicId: true,
      deliveryType: true,
      contentType: true,
      sizeBytes: true,
      displayOrder: true,
      width: true,
      height: true,
      durationSeconds: true,
    },
  },
  _count: { select: { likes: true, comments: true } },
  likes: { select: { userId: true, type: true } },
}

export function buildPostIncludeForViewer(viewerId) {
  return viewerId
    ? { ...postInclude, savedBy: { where: { userId: viewerId }, select: { id: true } } }
    : postInclude
}

function buildReactionStats(likes = [], viewerId) {
  const counts = Object.fromEntries(REACTION_ORDER.map((type) => [type, 0]))
  let myReaction = null
  for (const item of likes) {
    const type = item.type || 'LIKE'
    if (Object.hasOwn(counts, type)) {
      counts[type] += 1
    }
    if (item.userId === viewerId) {
      myReaction = type
    }
  }
  const topReactions = REACTION_ORDER
    .filter((type) => counts[type] > 0)
    .sort((a, b) => counts[b] - counts[a] || REACTION_ORDER.indexOf(a) - REACTION_ORDER.indexOf(b))
    .slice(0, 3)
    .map((type) => ({ type, count: counts[type] }))

  return {
    myReaction,
    likedByMe: Boolean(myReaction),
    totalReactions: likes.length,
    reactionSummary: counts,
    topReactions,
  }
}

export function serializePost(post, viewerId) {
  const reactionStats = buildReactionStats(post.likes, viewerId)
  return {
    ...post,
    category: post.category === 'NORMAL' ? 'OTHERS' : post.category,
    media: (post.media || []).map(serializePostMedia),
    ...reactionStats,
    savedByMe: Array.isArray(post.savedBy) ? post.savedBy.length > 0 : false,
    likes: undefined,
    savedBy: undefined,
  }
}

async function resolveCanonicalCustomCategory(rawCustomCategory) {
  const { label, key } = normalizeCustomCategoryName(rawCustomCategory)
  if (!key) return { customCategory: null, customCategoryKey: null }
  const existing = await prisma.post.findFirst({
    where: {
      customCategoryKey: key,
      customCategory: { not: null },
      isModerated: false,
    },
    select: { customCategory: true },
    orderBy: { createdAt: 'asc' },
  })
  return {
    customCategory: existing?.customCategory || label,
    customCategoryKey: key,
  }
}

export async function listCustomCategories(req, res) {
  const rows = await prisma.post.findMany({
    where: {
      category: { in: ['OTHERS', 'NORMAL'] },
      customCategory: { not: null },
      customCategoryKey: { not: null },
      isModerated: false,
      ...buildPostVisibilityWhere(req.user),
    },
    select: {
      customCategory: true,
      customCategoryKey: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 500,
  })

  const usedMap = new Map()
  for (const row of rows) {
    if (row.customCategoryKey && row.customCategory && !usedMap.has(row.customCategoryKey)) {
      usedMap.set(row.customCategoryKey, row.customCategory)
    }
  }

  const allMap = new Map(usedMap)
  for (const suggestion of CURATED_CUSTOM_CATEGORIES) {
    const key = suggestion.toLowerCase()
    if (!allMap.has(key)) allMap.set(key, suggestion)
  }

  res.json({
    data: {
      used: [...usedMap.values()],
      suggestions: [...allMap.values()],
    },
  })
}

export async function getPostById(req, res) {
  const post = await prisma.post.findUnique({
    where: { id: req.params.postId },
    include: {
      ...postInclude,
      author: {
        select: {
          ...postInclude.author.select,
          accountStatus: true,
        },
      },
      savedBy: { where: { userId: req.user.sub }, select: { id: true } },
    },
  })
  if (!post || post.isModerated || post.author?.accountStatus !== 'ACTIVE' || !canUserViewPost(post, req.user)) {
    throw new AppError('Post not found', 404)
  }
  const { author, ...rest } = post
  const { accountStatus: _accountStatus, ...safeAuthor } = author
  res.json({ data: serializePost({ ...rest, author: safeAuthor }, req.user.sub) })
}

export async function listPosts(req, res) {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1)
  const limit = Math.min(30, Math.max(1, Number.parseInt(req.query.limit, 10) || 15))
  const rawCategory = req.validated?.query?.category ?? req.query.category
  const category = typeof rawCategory === 'string' && rawCategory.trim() === '' ? undefined : rawCategory
  if (category !== undefined && !validPostCategories.has(category)) {
    throw new AppError('Invalid post category', 400)
  }

  const rawCustomCategory = typeof req.query.customCategory === 'string' ? req.query.customCategory.trim() : ''
  const customKey = rawCustomCategory ? normalizeCustomCategoryName(rawCustomCategory).key : ''
  const departments = parseListQueryParam(req.query.departments)
  const workingFields = parseListQueryParam(req.query.workingFields)
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 80) : ''
  const authorFilter = buildUserFilterWhere(departments, workingFields)

  const categoryClause =
    category === 'OTHERS' || category === 'NORMAL'
      ? { category: { in: ['OTHERS', 'NORMAL'] } }
      : category
        ? { category }
        : {}

  const where = {
    ...categoryClause,
    ...(customKey ? { customCategoryKey: customKey } : {}),
    isModerated: false,
    ...buildPostVisibilityWhere(req.user),
    ...(departments.length > 0 || workingFields.length > 0
      ? { author: { accountStatus: 'ACTIVE', ...authorFilter } }
      : {}),
  }

  if (search) {
    const candidates = await prisma.post.findMany({
      where,
      include: { ...postInclude, savedBy: { where: { userId: req.user.sub }, select: { id: true } } },
      orderBy: { createdAt: 'desc' },
      take: 300,
    })
    const ranked = rankPostsByQuery(candidates, search)
    const total = ranked.length
    const paged = ranked.slice((page - 1) * limit, page * limit)
    return res.json({
      data: paged.map((post) => serializePost(post, req.user.sub)),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    })
  }

  const [items, total] = await Promise.all([
    prisma.post.findMany({ where, include: { ...postInclude, savedBy: { where: { userId: req.user.sub }, select: { id: true } } }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
    prisma.post.count({ where }),
  ])
  res.json({ data: items.map((post) => serializePost(post, req.user.sub)), pagination: { page, limit, total, pages: Math.ceil(total / limit) } })
}

export async function createPost(req, res) {
  const user = await prisma.user.findUnique({ where: { id: req.user.sub }, select: { role: true, accountStatus: true } })
  if (!user) throw new AppError('Authentication required', 401)
  if (user.accountStatus !== 'ACTIVE') throw new AppError('Your account is not active', 403)
  if (!['ALUMNI', 'STAFF'].includes(user.role)) {
    throw new AppError('Only active alumni and staff accounts can publish community posts', 403)
  }

  const { category: requestedCategory, customCategory: rawCustomCategory, title, body, visibleToRoles, mediaIds = [], clientMutationId, eventDetails, jobDetails } = req.validated.body
  const category = requestedCategory === 'NORMAL' ? 'OTHERS' : requestedCategory
  const audienceRoles = normalizeAudienceRoles(visibleToRoles)
  const uniqueMediaIds = [...new Set(mediaIds)]
  if (uniqueMediaIds.length !== mediaIds.length) {
    throw new AppError('Duplicate media attachments are not allowed', 400)
  }

  const { customCategory, customCategoryKey } =
    category === 'OTHERS' && rawCustomCategory
      ? await resolveCanonicalCustomCategory(rawCustomCategory)
      : { customCategory: null, customCategoryKey: null }

  if (requestedCategory === 'OTHERS' && !customCategoryKey) {
    throw new AppError('Provide a valid category name for Others posts', 400)
  }

  if (clientMutationId) {
    const existingPost = await prisma.post.findUnique({
      where: { authorId_clientMutationId: { authorId: req.user.sub, clientMutationId } },
      include: postInclude,
    })
    if (existingPost) {
      return res.status(200).json({ data: serializePost(existingPost, req.user.sub) })
    }
  }

  const post = await prisma.$transaction(async (tx) => {
    if (uniqueMediaIds.length > 0) {
      const assets = await tx.media.findMany({
        where: { id: { in: uniqueMediaIds } },
        select: { id: true, ownerId: true, postId: true, type: true },
      })

      if (assets.length !== uniqueMediaIds.length) {
        throw new AppError('One or more attached media items were not found', 400)
      }
      if (assets.some((item) => item.ownerId !== req.user.sub)) {
        throw new AppError('You cannot attach media owned by another member', 403)
      }
      if (assets.some((item) => item.postId !== null)) {
        throw new AppError('One or more media items are already attached to another post', 409)
      }

      const types = new Set(assets.map((item) => item.type))
      if (types.size > 1) {
        throw new AppError('Do not mix images and videos in the same post', 400)
      }
      if (types.has('VIDEO') && assets.length > mediaLimits.videoMaxCount) {
        throw new AppError(`Maximum ${mediaLimits.videoMaxCount} video per post`, 400)
      }
      if (types.has('IMAGE') && assets.length > mediaLimits.imageMaxCount) {
        throw new AppError(`Maximum ${mediaLimits.imageMaxCount} images per post`, 400)
      }
    }

    let linkedEventId = null
    let linkedJobId = null
    let resolvedTitle = title || null

    if (category === 'EVENT' && eventDetails) {
      const createdEvent = await tx.event.create({
        data: {
          creatorId: req.user.sub,
          title: eventDetails.title,
          description: body,
          location: eventDetails.location || null,
          startsAt: new Date(eventDetails.startsAt),
          endsAt: eventDetails.endsAt ? new Date(eventDetails.endsAt) : null,
          registrationUrl: eventDetails.registrationUrl || null,
          status: 'PUBLISHED',
        },
        select: { id: true },
      })
      linkedEventId = createdEvent.id
      resolvedTitle = resolvedTitle || eventDetails.title
    } else if ((category === 'JOB' || category === 'INTERNSHIP') && jobDetails) {
      const isInternship = category === 'INTERNSHIP'
      const employmentLabel = isInternship && jobDetails.duration
        ? (jobDetails.employmentType ? `${jobDetails.employmentType} · ${jobDetails.duration}` : jobDetails.duration)
        : (jobDetails.employmentType || null)

      const createdJob = await tx.job.create({
        data: {
          creatorId: req.user.sub,
          title: jobDetails.title,
          company: jobDetails.company,
          description: body,
          location: jobDetails.location || null,
          employmentType: employmentLabel,
          applicationUrl: jobDetails.applicationUrl || null,
          isInternship,
          closesAt: jobDetails.closesAt ? new Date(jobDetails.closesAt) : null,
          status: 'PUBLISHED',
        },
        select: { id: true },
      })
      linkedJobId = createdJob.id
      resolvedTitle = resolvedTitle || jobDetails.title
    }

    const created = await tx.post.create({
      data: {
        authorId: req.user.sub,
        category,
        customCategory,
        customCategoryKey,
        title: resolvedTitle,
        body: body || '',
        visibleToRoles: audienceRoles,
        linkedEventId,
        linkedJobId,
        ...(clientMutationId ? { clientMutationId } : {}),
      },
    })

    for (let index = 0; index < uniqueMediaIds.length; index += 1) {
      const updated = await tx.media.updateMany({
        where: { id: uniqueMediaIds[index], ownerId: req.user.sub, postId: null },
        data: { postId: created.id, displayOrder: index },
      })
      if (updated.count !== 1) {
        throw new AppError('Media attachment could not be claimed exclusively', 409)
      }
    }

    return tx.post.findUnique({
      where: { id: created.id },
      include: postInclude,
    })
  })

  res.status(201).json({ data: serializePost(post, req.user.sub) })
}

export async function addComment(req, res) {
  const post = await prisma.post.findUnique({ where: { id: req.params.postId }, select: { id: true, authorId: true, isModerated: true, visibleToRoles: true } })
  if (!canUserViewPost(post, req.user)) throw new AppError('Post not found', 404)
  const comment = await prisma.comment.create({ data: { postId: post.id, authorId: req.user.sub, body: req.validated.body.body }, include: { author: { select: { id: true, name: true, role: true, profileImageUrl: true } } } })
  if (post.authorId !== req.user.sub) await prisma.notification.create({ data: { recipientId: post.authorId, actorId: req.user.sub, type: 'POST_INTERACTION', message: 'commented on your post' } })
  res.status(201).json({ data: comment })
}

export async function listComments(req, res) {
  const post = await prisma.post.findUnique({ where: { id: req.params.postId }, select: { id: true, authorId: true, isModerated: true, visibleToRoles: true } })
  if (!canUserViewPost(post, req.user)) throw new AppError('Post not found', 404)
  const comments = await prisma.comment.findMany({ where: { postId: post.id }, include: { author: { select: { id: true, name: true, role: true, profileImageUrl: true } } }, orderBy: { createdAt: 'asc' }, take: 100 })
  res.json({ data: comments })
}

export async function updatePost(req, res) {
  const [user, post] = await Promise.all([
    prisma.user.findUnique({ where: { id: req.user.sub }, select: { role: true, accountStatus: true } }),
    prisma.post.findUnique({
      where: { id: req.params.postId },
      select: {
        id: true,
        authorId: true,
        category: true,
        customCategory: true,
        customCategoryKey: true,
        isModerated: true,
        linkedEventId: true,
        linkedJobId: true,
        body: true,
      },
    }),
  ])
  if (!user) throw new AppError('Authentication required', 401)
  if (user.accountStatus !== 'ACTIVE') throw new AppError('Your account is not active', 403)
  if (!post || post.isModerated) throw new AppError('Post not found', 404)
  if (post.authorId !== req.user.sub) throw new AppError('You can only edit your own posts', 403)
  if (!['ALUMNI', 'STAFF'].includes(user.role)) {
    throw new AppError('Only active alumni and staff accounts can edit posts', 403)
  }

  const { category: requestedCategory, title, body, customCategory: rawCustomCategory, visibleToRoles, eventDetails, jobDetails } = req.validated.body
  const nextCategory = requestedCategory
    ? (requestedCategory === 'NORMAL' ? 'OTHERS' : requestedCategory)
    : (post.category === 'NORMAL' ? 'OTHERS' : post.category)
  const isOthersCategory = nextCategory === 'OTHERS'

  let resolvedCustomCategory
  if (rawCustomCategory !== undefined) {
    if (!isOthersCategory) {
      if (rawCustomCategory !== null) {
        throw new AppError('Custom category names apply only to Others posts', 400)
      }
    } else if (rawCustomCategory === null || String(rawCustomCategory).trim().length < 2) {
      throw new AppError('Provide a category name of at least 2 characters', 400)
    } else {
      resolvedCustomCategory = await resolveCanonicalCustomCategory(rawCustomCategory)
    }
  } else if (requestedCategory && isOthersCategory && !post.customCategoryKey) {
    throw new AppError('Provide a category name of at least 2 characters for Others posts', 400)
  }

  const shouldClearLinkedEvent = Boolean(post.linkedEventId && nextCategory !== 'EVENT')
  const shouldClearLinkedJob = Boolean(post.linkedJobId && !['JOB', 'INTERNSHIP'].includes(nextCategory))

  const updated = await prisma.$transaction(async (tx) => {
    const nextPost = await tx.post.update({
      where: { id: post.id },
      data: {
        ...(requestedCategory ? { category: nextCategory } : {}),
        ...(title !== undefined ? { title } : {}),
        ...(body !== undefined ? { body } : {}),
        ...(!isOthersCategory
          ? { customCategory: null, customCategoryKey: null }
          : resolvedCustomCategory
            ? {
                customCategory: resolvedCustomCategory.customCategory,
                customCategoryKey: resolvedCustomCategory.customCategoryKey,
              }
            : {}),
        ...(visibleToRoles !== undefined ? { visibleToRoles: normalizeAudienceRoles(visibleToRoles) } : {}),
        ...(shouldClearLinkedEvent ? { linkedEventId: null } : {}),
        ...(shouldClearLinkedJob ? { linkedJobId: null } : {}),
      },
      include: buildPostIncludeForViewer(req.user.sub),
    })

    if (shouldClearLinkedEvent) {
      await tx.event.deleteMany({ where: { id: post.linkedEventId } })
    } else if (post.linkedEventId && (eventDetails || body !== undefined || title !== undefined)) {
      await tx.event.update({
        where: { id: post.linkedEventId },
        data: {
          ...(eventDetails?.title || title ? { title: eventDetails?.title || title } : {}),
          ...(body !== undefined ? { description: body } : {}),
          ...(eventDetails?.location !== undefined ? { location: eventDetails.location || null } : {}),
          ...(eventDetails?.startsAt ? { startsAt: new Date(eventDetails.startsAt) } : {}),
          ...(eventDetails?.endsAt !== undefined ? { endsAt: eventDetails.endsAt ? new Date(eventDetails.endsAt) : null } : {}),
          ...(eventDetails?.registrationUrl !== undefined ? { registrationUrl: eventDetails.registrationUrl || null } : {}),
        },
      })
    }

    if (shouldClearLinkedJob) {
      await tx.job.deleteMany({ where: { id: post.linkedJobId } })
    } else if (post.linkedJobId && (requestedCategory || jobDetails || body !== undefined || title !== undefined)) {
      await tx.job.update({
        where: { id: post.linkedJobId },
        data: {
          ...(requestedCategory ? { isInternship: nextCategory === 'INTERNSHIP' } : {}),
          ...(jobDetails?.title || title ? { title: jobDetails?.title || title } : {}),
          ...(jobDetails?.company ? { company: jobDetails.company } : {}),
          ...(body !== undefined ? { description: body } : {}),
          ...(jobDetails?.location !== undefined ? { location: jobDetails.location || null } : {}),
          ...(jobDetails?.employmentType !== undefined ? { employmentType: jobDetails.employmentType || null } : {}),
          ...(jobDetails?.applicationUrl !== undefined ? { applicationUrl: jobDetails.applicationUrl || null } : {}),
          ...(jobDetails?.closesAt !== undefined ? { closesAt: jobDetails.closesAt ? new Date(jobDetails.closesAt) : null } : {}),
        },
      })
    }

    return tx.post.findUnique({
      where: { id: nextPost.id },
      include: buildPostIncludeForViewer(req.user.sub),
    })
  })

  res.json({ data: serializePost(updated, req.user.sub) })
}

export async function deletePost(req, res) {
  const post = await prisma.post.findUnique({
    where: { id: req.params.postId },
    select: {
      id: true,
      authorId: true,
      linkedEventId: true,
      linkedJobId: true,
      media: { select: { id: true, publicId: true, type: true, deliveryType: true } },
    },
  })
  if (!post) throw new AppError('Post not found', 404)
  if (post.authorId !== req.user.sub && req.user.role !== 'ADMIN') throw new AppError('You cannot delete this post', 403)

  await prisma.$transaction(async (tx) => {
    if (post.media.length > 0) {
      await tx.media.deleteMany({ where: { postId: post.id } })
    }
    await tx.post.delete({ where: { id: post.id } })
    if (post.linkedEventId) {
      await tx.event.deleteMany({ where: { id: post.linkedEventId } })
    }
    if (post.linkedJobId) {
      await tx.job.deleteMany({ where: { id: post.linkedJobId } })
    }
  })

  await cleanupCloudinaryAssetsSafely(post.media)
  res.status(204).end()
}

export async function toggleLike(req, res) {
  const post = await prisma.post.findUnique({ where: { id: req.params.postId }, select: { id: true, authorId: true, isModerated: true, visibleToRoles: true } })
  if (!canUserViewPost(post, req.user)) throw new AppError('Post not found', 404)
  const requestedType = req.validated?.body?.type
  const where = { postId_userId: { postId: post.id, userId: req.user.sub } }
  const existing = await prisma.like.findUnique({ where, select: { id: true, type: true } })

  const nextType = requestedType || ReactionType.LIKE
  let hasReaction = false

  if (existing) {
    if (!requestedType || existing.type === requestedType) {
      await prisma.like.deleteMany({ where: { postId: post.id, userId: req.user.sub } })
      hasReaction = false
    } else {
      await prisma.like.update({ where: { id: existing.id }, data: { type: requestedType } })
      hasReaction = true
    }
  } else {
    hasReaction = true
    try {
      await prisma.$transaction(async (tx) => {
        await tx.like.create({
          data: requestedType
            ? { postId: post.id, userId: req.user.sub, type: nextType }
            : { postId: post.id, userId: req.user.sub },
        })
        if (post.authorId !== req.user.sub) {
          const message =
            nextType === ReactionType.LIKE
              ? 'liked your post'
              : `reacted (${nextType.toLowerCase()}) to your post`
          await tx.notification.create({ data: { recipientId: post.authorId, actorId: req.user.sub, type: 'POST_INTERACTION', message } })
        }
      })
    } catch (error) {
      if (error.code !== 'P2002') throw error
      if (requestedType) {
        await prisma.like.updateMany({ where: { postId: post.id, userId: req.user.sub }, data: { type: requestedType } })
      }
    }
  }

  if (typeof prisma.like.findMany !== 'function') {
    return res.json({ data: { liked: hasReaction } })
  }

  const updatedLikes = await prisma.like.findMany({
    where: { postId: post.id },
    select: { userId: true, type: true },
  })
  const stats = buildReactionStats(updatedLikes, req.user.sub)
  res.json({
    data: {
      liked: stats.likedByMe,
      reaction: stats.myReaction,
      reactionSummary: stats.reactionSummary,
      topReactions: stats.topReactions,
      totalReactions: stats.totalReactions,
    },
  })
}

export async function toggleSave(req, res) {
  const post = await prisma.post.findUnique({ where: { id: req.params.postId }, select: { id: true, authorId: true, isModerated: true, visibleToRoles: true } })
  if (!canUserViewPost(post, req.user)) throw new AppError('Post not found', 404)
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
  const items = await prisma.savedPost.findMany({
    where: {
      userId: req.user.sub,
      post: {
        isModerated: false,
        ...buildPostVisibilityWhere(req.user),
      },
    },
    include: { post: { include: postInclude } },
    orderBy: { createdAt: 'desc' },
    take: 50,
  })
  res.json({ data: items.map(({ post, ...saved }) => ({ ...saved, post: serializePost({ ...post, savedBy: [{ id: saved.id }] }, req.user.sub) })) })
}

export async function reportPost(req, res) {
  const post = await prisma.post.findUnique({ where: { id: req.params.postId }, select: { id: true, authorId: true, isModerated: true, visibleToRoles: true } })
  if (!canUserViewPost(post, req.user)) throw new AppError('Post not found', 404)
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

export async function createPermissionRequest(_req, _res) {
  throw new AppError('Community publishing is reserved for active alumni and staff accounts.', 403)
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
