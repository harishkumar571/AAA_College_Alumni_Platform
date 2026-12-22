import { prisma } from '../config/database.js'
import { buildUserFilterWhere, getAvailableFilterOptions, parseListQueryParam } from '../utils/filterHelpers.js'
import { rankMembersByQuery } from '../utils/fuzzySearch.js'
import { buildListingSourcePostWhere, buildPostVisibilityWhere } from '../utils/postVisibility.js'

const pageSchema = (value, fallback) => Math.max(1, Number.parseInt(value, 10) || fallback)
const takeSchema = (value) => Math.min(30, Math.max(1, Number.parseInt(value, 10) || 12))

export async function getPublicFilterOptions(_req, res) {
  const options = await getAvailableFilterOptions({ role: 'ALUMNI' })
  res.json({ data: options })
}

export async function getPublicStats(req, res) {
  const now = new Date()
  const listingFilter = buildListingSourcePostWhere(req.user)
  const [alumni, opportunities, upcomingEvents] = await Promise.all([
    prisma.user.count({ where: { role: 'ALUMNI', accountStatus: 'ACTIVE' } }),
    prisma.job.count({
      where: {
        status: 'PUBLISHED',
        AND: [
          { OR: [{ closesAt: null }, { closesAt: { gte: now } }] },
          listingFilter,
        ],
      },
    }),
    prisma.event.count({
      where: {
        status: 'PUBLISHED',
        startsAt: { gte: now },
        ...listingFilter,
      },
    }),
  ])
  res.set({
    'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
    Pragma: 'no-cache',
    Expires: '0',
    'Surrogate-Control': 'no-store',
  })
  res.json({ data: { alumni, opportunities, upcomingEvents } })
}

export async function listPublicAlumni(req, res) {
  const page = pageSchema(req.query.page, 1)
  const limit = takeSchema(req.query.limit)
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 80) : ''
  const department = typeof req.query.department === 'string' ? req.query.department.trim().slice(0, 80) : ''
  const departments = parseListQueryParam(req.query.departments)
  const workingFields = parseListQueryParam(req.query.workingFields)
  const filterWhere = buildUserFilterWhere(departments, workingFields)
  const year = Number.parseInt(req.query.graduationYear, 10)
  const where = {
    role: 'ALUMNI',
    accountStatus: 'ACTIVE',
    ...(department ? { department: { contains: department, mode: 'insensitive' } } : {}),
    ...(Number.isInteger(year) ? { graduationYear: year } : {}),
    ...filterWhere,
  }
  const alumniSelect = {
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
  if (search) {
    const candidates = await prisma.user.findMany({
      where,
      select: alumniSelect,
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
      select: alumniSelect,
      orderBy: [{ name: 'asc' }, { createdAt: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.user.count({ where }),
  ])
  res.json({ data: items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } })
}

export async function listPublicEvents(req, res) {
  const page = pageSchema(req.query.page, 1)
  const limit = takeSchema(req.query.limit)
  const now = new Date()
  const visibilityWhere = buildPostVisibilityWhere(req.user)
  const where = {
    status: 'PUBLISHED',
    startsAt: { gte: now },
    creator: { accountStatus: 'ACTIVE' },
    ...buildListingSourcePostWhere(req.user),
  }
  const [items, total, legacyPosts] = await Promise.all([
    prisma.event.findMany({
      where,
      select: {
        id: true,
        title: true,
        description: true,
        location: true,
        startsAt: true,
        endsAt: true,
        registrationUrl: true,
        creator: { select: { id: true, name: true, role: true, profileImageUrl: true } },
        sourcePost: { select: { id: true } },
      },
      orderBy: { startsAt: 'asc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.event.count({ where }),
    page === 1
      ? prisma.post.findMany({
          where: {
            category: 'EVENT',
            linkedEventId: null,
            isModerated: false,
            author: { accountStatus: 'ACTIVE' },
            ...visibilityWhere,
          },
          select: {
            id: true,
            title: true,
            body: true,
            category: true,
            createdAt: true,
            author: { select: { id: true, name: true, role: true, profileImageUrl: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 10,
        })
      : Promise.resolve([]),
  ])
  res.json({
    data: items,
    communityNotices: legacyPosts,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  })
}

export async function listPublicJobs(req, res) {
  const page = pageSchema(req.query.page, 1)
  const limit = takeSchema(req.query.limit)
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 80) : ''
  const typeFilter = ['job', 'internship'].includes(req.query.type) ? req.query.type : 'all'

  const visibilityWhere = buildPostVisibilityWhere(req.user)
  const where = {
    status: 'PUBLISHED',
    creator: { accountStatus: 'ACTIVE' },
    ...(typeFilter === 'job' ? { isInternship: false } : typeFilter === 'internship' ? { isInternship: true } : {}),
    AND: [
      { OR: [{ closesAt: null }, { closesAt: { gte: new Date() } }] },
      buildListingSourcePostWhere(req.user),
      ...(search
        ? [
            {
              OR: [
                { title: { contains: search, mode: 'insensitive' } },
                { company: { contains: search, mode: 'insensitive' } },
                { location: { contains: search, mode: 'insensitive' } },
              ],
            },
          ]
        : []),
    ],
  }

  const legacyCategories =
    typeFilter === 'job'
      ? ['JOB']
      : typeFilter === 'internship'
        ? ['INTERNSHIP']
        : ['JOB', 'INTERNSHIP']

  const [items, total, legacyPosts] = await Promise.all([
    prisma.job.findMany({
      where,
      select: {
        id: true,
        title: true,
        company: true,
        description: true,
        location: true,
        employmentType: true,
        applicationUrl: true,
        isInternship: true,
        closesAt: true,
        createdAt: true,
        creator: { select: { id: true, name: true, role: true, profileImageUrl: true } },
        sourcePost: { select: { id: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.job.count({ where }),
    page === 1
      ? prisma.post.findMany({
          where: {
            category: { in: legacyCategories },
            linkedJobId: null,
            isModerated: false,
            author: { accountStatus: 'ACTIVE' },
            ...visibilityWhere,
            ...(search
              ? {
                  OR: [
                    { title: { contains: search, mode: 'insensitive' } },
                    { body: { contains: search, mode: 'insensitive' } },
                  ],
                }
              : {}),
          },
          select: {
            id: true,
            title: true,
            body: true,
            category: true,
            createdAt: true,
            author: { select: { id: true, name: true, role: true, profileImageUrl: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 10,
        })
      : Promise.resolve([]),
  ])
  res.json({
    data: items,
    communityNotices: legacyPosts,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  })
}
