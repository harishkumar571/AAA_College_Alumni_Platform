import { prisma } from '../config/database.js'
import { deleteCloudinaryAsset, uploadImageBuffer } from '../services/cloudinary.service.js'
import { AppError } from '../utils/AppError.js'
import { detectPostImageBuffer } from '../utils/mediaValidation.js'
import { buildPostVisibilityWhere } from '../utils/postVisibility.js'

const profileSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  accountStatus: true,
  alumniVerified: true,
  canPublish: true,
  headline: true,
  bio: true,
  department: true,
  workingField: true,
  skills: true,
  graduationYear: true,
  location: true,
  company: true,
  jobTitle: true,
  website: true,
  profileImageUrl: true,
  coverImageUrl: true,
  createdAt: true,
}

export async function getProfile(req, res) {
  const user = await prisma.user.findUnique({ where: { id: req.params.userId }, select: profileSelect })
  if (!user || user.accountStatus !== 'ACTIVE' || (user.role === 'ADMIN' && user.id !== req.user.sub)) {
    throw new AppError('Profile not found', 404)
  }
  const self = user.id === req.user.sub
  const [posts, connections, relationship] = await Promise.all([
    prisma.post.count({
      where: {
        authorId: user.id,
        isModerated: false,
        ...(self ? {} : buildPostVisibilityWhere(req.user)),
      },
    }),
    prisma.connection.count({ where: { status: 'ACCEPTED', OR: [{ senderId: user.id }, { recipientId: user.id }] } }),
    self
      ? Promise.resolve(null)
      : prisma.connection.findFirst({
          where: { OR: [{ senderId: req.user.sub, recipientId: user.id }, { senderId: user.id, recipientId: req.user.sub }] },
          select: { id: true, status: true, senderId: true },
        }),
  ])
  res.json({
    data: {
      ...user,
      email: self ? user.email : undefined,
      canPublish: self ? user.canPublish : undefined,
      counts: { posts, connections },
      relationship,
    },
  })
}

export async function updateProfile(req, res) {
  const data = req.validated.body
  let previousPublicId = null
  if (Object.hasOwn(data, 'profileImageUrl') && data.profileImageUrl === null) {
    const existing = await prisma.user.findUnique({
      where: { id: req.user.sub },
      select: { profileImagePublicId: true },
    })
    previousPublicId = existing?.profileImagePublicId ?? null
    data.profileImagePublicId = null
  }

  const user = await prisma.user.update({ where: { id: req.user.sub }, data, select: profileSelect })

  if (previousPublicId) {
    await deleteCloudinaryAsset(previousPublicId, { type: 'IMAGE', deliveryType: 'upload' }).catch(() => {})
  }

  res.json({ data: user })
}

export async function uploadAvatar(req, res) {
  if (!req.file) {
    throw new AppError('A JPG, PNG, or WebP profile image is required', 400)
  }

  const detected = detectPostImageBuffer(req.file.buffer)
  if (!detected || detected.mimeType !== req.file.mimetype) {
    throw new AppError('The uploaded file is not a valid JPG, PNG, or WebP image', 415)
  }

  const existing = await prisma.user.findUnique({
    where: { id: req.user.sub },
    select: { profileImagePublicId: true },
  })
  const previousPublicId = existing?.profileImagePublicId ?? null

  const uploaded = await uploadImageBuffer(req.file.buffer, 'college-alumni-platform/profiles')

  let updatedUser
  try {
    updatedUser = await prisma.user.update({
      where: { id: req.user.sub },
      data: {
        profileImageUrl: uploaded.url,
        profileImagePublicId: uploaded.publicId,
      },
      select: profileSelect,
    })
  } catch {
    await deleteCloudinaryAsset(uploaded.publicId, { type: 'IMAGE', deliveryType: 'upload' }).catch(() => {})
    throw new AppError('Could not save profile picture', 500)
  }

  if (previousPublicId && previousPublicId !== uploaded.publicId) {
    await deleteCloudinaryAsset(previousPublicId, { type: 'IMAGE', deliveryType: 'upload' }).catch((error) => {
      console.warn('Cloudinary cleanup warning after profile avatar replacement:', {
        userId: req.user.sub,
        code: error?.code ?? null,
        httpCode: error?.http_code ?? null,
      })
    })
  }

  res.json({ data: updatedUser })
}

export async function removeAvatar(req, res) {
  const existing = await prisma.user.findUnique({
    where: { id: req.user.sub },
    select: { profileImagePublicId: true },
  })
  const previousPublicId = existing?.profileImagePublicId ?? null

  const updatedUser = await prisma.user.update({
    where: { id: req.user.sub },
    data: {
      profileImageUrl: null,
      profileImagePublicId: null,
    },
    select: profileSelect,
  })

  if (previousPublicId) {
    await deleteCloudinaryAsset(previousPublicId, { type: 'IMAGE', deliveryType: 'upload' }).catch((error) => {
      console.warn('Cloudinary cleanup warning after profile avatar removal:', {
        userId: req.user.sub,
        code: error?.code ?? null,
        httpCode: error?.http_code ?? null,
      })
    })
  }

  res.json({ data: updatedUser })
}
