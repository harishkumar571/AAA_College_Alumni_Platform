import { prisma } from '../config/database.js'
import { buildPostIncludeForViewer, serializePost } from './posts.controller.js'
import { buildUserFilterWhere, getAvailableFilterOptions, parseListQueryParam } from '../utils/filterHelpers.js'
import { rankMembersByQuery, rankPostsByQuery } from '../utils/fuzzySearch.js'
import { buildPostVisibilityWhere } from '../utils/postVisibility.js'

const pageSchema = (value, fallback) => Math.max(1, Number.parseInt(value, 10) || fallback)
const takeSchema = (value) => Math.min(30, Math.max(1, Number.parseInt(value, 10) || 12))

function setNoStoreHeaders(res) {
  res.set({
    'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
    Pragma: 'no-cache',
    Expires: '0',
    'Surrogate-Control': 'no-store',
  })
}

export async function getPublicFilterOptions(_req, res) {
  const options = await getAvailableFilterOptions({ role: 'ALUMNI' })
  res.json({ data: options })
}

export async function getPublicStats(req, res) {
  const now = new Date()
  const postVisibilityWhere = buildPostVisibilityWhere(req.user)
  const [alumni, standaloneJobs, opportunityPosts, standaloneEvents, eventPosts] = await Promise.all([
    prisma.user.count({ where: { role: 'ALUMNI', accountStatus: 'ACTIVE' } }),
    prisma.job.count({
      where: {
        status: 'PUBLISHED',
        sourcePost: { is: null },
        creator: { accountStatus: 'ACTIVE' },
        OR: [{ closesAt: null }, { closesAt: { gte: now } }],
      },
    }),
    prisma.post.count({
      where: {
        category: { in: ['JOB', 'INTERNSHIP'] },
        isModerated: false,
        author: { accountStatus: 'ACTIVE' },
        ...postVisibilityWhere,
        OR: [
          { linkedJobId: null },
          { linkedJob: { status: 'PUBLISHED', OR: [{ closesAt: null }, { closesAt: { gte: now } }] } },
        ],
      },
    }),
    prisma.event.count({
      where: {
        status: 'PUBLISHED',
        startsAt: { gte: now },
        sourcePost: { is: null },
        creator: { accountStatus: 'ACTIVE' },
      },
    }),
    prisma.post.count({
      where: {
        category: 'EVENT',
        isModerated: false,
        author: { accountStatus: 'ACTIVE' },
        ...postVisibilityWhere,
        OR: [
          { linkedEventId: null },
          { linkedEvent: { status: 'PUBLISHED', startsAt: { gte: now } } },
        ],
      },
    }),
  ])
  setNoStoreHeaders(res)
  res.json({
    data: {
      alumni,
      opportunities: standaloneJobs + opportunityPosts,
      upcomingEvents: standaloneEvents + eventPosts,
    },
  })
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
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 80) : ''
  const now = new Date()
  const viewerId = req.user?.sub || null
  const visibilityWhere = buildPostVisibilityWhere(req.user)

  const standaloneWhere = {
    status: 'PUBLISHED',
    startsAt: { gte: now },
    sourcePost: { is: null },
    creator: { accountStatus: 'ACTIVE' },
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: 'insensitive' } },
            { description: { contains: search, mode: 'insensitive' } },
            { location: { contains: search, mode: 'insensitive' } },
            { creator: { name: { contains: search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  }

  const eventPostWhere = {
    category: 'EVENT',
    isModerated: false,
    author: { accountStatus: 'ACTIVE' },
    ...visibilityWhere,
    OR: [
      { linkedEventId: null },
      { linkedEvent: { status: 'PUBLISHED' } },
    ],
  }

  const [rawPosts, standaloneEvents] = await Promise.all([
    prisma.post.findMany({
      where: eventPostWhere,
      include: buildPostIncludeForViewer(viewerId),
      orderBy: { createdAt: 'desc' },
      take: 300,
    }),
    prisma.event.findMany({
      where: standaloneWhere,
      select: {
        id: true,
        title: true,
        description: true,
        location: true,
        startsAt: true,
        endsAt: true,
        registrationUrl: true,
        createdAt: true,
        creator: { select: { id: true, name: true, role: true, profileImageUrl: true } },
      },
      orderBy: { startsAt: 'asc' },
      take: 200,
    }),
  ])

  const filteredPosts = search ? rankPostsByQuery(rawPosts, search) : rawPosts
  const postEntries = filteredPosts.map((post) => {
    const serialized = serializePost(post, viewerId)
    return {
      id: serialized.id,
      entryType: 'post',
      title: serialized.linkedEvent?.title || serialized.title || 'Community Event',
      description: serialized.body,
      location: serialized.linkedEvent?.location || null,
      startsAt: serialized.linkedEvent?.startsAt || null,
      endsAt: serialized.linkedEvent?.endsAt || null,
      registrationUrl: serialized.linkedEvent?.registrationUrl || null,
      createdAt: serialized.createdAt,
      creator: serialized.author,
      post: serialized,
    }
  })

  const standaloneEntries = standaloneEvents.map((ev) => ({
    ...ev,
    entryType: 'event',
  }))

  const combined = [...postEntries, ...standaloneEntries]
  if (!search) {
    combined.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  }

  const total = combined.length
  const paged = combined.slice((page - 1) * limit, page * limit)

  setNoStoreHeaders(res)
  res.json({
    data: paged,
    communityNotices: [],
    pagination: { page, limit, total, pages: total > 0 ? Math.ceil(total / limit) : 0 },
  })
}

export async function listPublicJobs(req, res) {
  const page = pageSchema(req.query.page, 1)
  const limit = takeSchema(req.query.limit)
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 80) : ''
  const typeFilter = ['job', 'internship'].includes(req.query.type) ? req.query.type : 'all'
  const now = new Date()
  const viewerId = req.user?.sub || null
  const visibilityWhere = buildPostVisibilityWhere(req.user)

  const postCategories =
    typeFilter === 'job'
      ? ['JOB']
      : typeFilter === 'internship'
        ? ['INTERNSHIP']
        : ['JOB', 'INTERNSHIP']

  const standaloneWhere = {
    status: 'PUBLISHED',
    sourcePost: { is: null },
    creator: { accountStatus: 'ACTIVE' },
    ...(typeFilter === 'job' ? { isInternship: false } : typeFilter === 'internship' ? { isInternship: true } : {}),
    AND: [
      { OR: [{ closesAt: null }, { closesAt: { gte: now } }] },
      ...(search
        ? [
            {
              OR: [
                { title: { contains: search, mode: 'insensitive' } },
                { company: { contains: search, mode: 'insensitive' } },
                { location: { contains: search, mode: 'insensitive' } },
                { description: { contains: search, mode: 'insensitive' } },
                { employmentType: { contains: search, mode: 'insensitive' } },
                { creator: { name: { contains: search, mode: 'insensitive' } } },
              ],
            },
          ]
        : []),
    ],
  }

  const opportunityPostWhere = {
    category: { in: postCategories },
    isModerated: false,
    author: { accountStatus: 'ACTIVE' },
    ...visibilityWhere,
    OR: [
      { linkedJobId: null },
      { linkedJob: { status: 'PUBLISHED', OR: [{ closesAt: null }, { closesAt: { gte: now } }] } },
    ],
  }

  const [rawPosts, standaloneJobs] = await Promise.all([
    prisma.post.findMany({
      where: opportunityPostWhere,
      include: buildPostIncludeForViewer(viewerId),
      orderBy: { createdAt: 'desc' },
      take: 300,
    }),
    prisma.job.findMany({
      where: standaloneWhere,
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
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    }),
  ])

  const filteredPosts = search ? rankPostsByQuery(rawPosts, search) : rawPosts
  const postEntries = filteredPosts.map((post) => {
    const serialized = serializePost(post, viewerId)
    const isInternship = serialized.category === 'INTERNSHIP'
    return {
      id: serialized.id,
      entryType: 'post',
      title: serialized.linkedJob?.title || serialized.title || (isInternship ? 'Internship Opportunity' : 'Job Opportunity'),
      company: serialized.linkedJob?.company || serialized.author?.company || serialized.author?.name || '',
      description: serialized.body,
      location: serialized.linkedJob?.location || null,
      employmentType: serialized.linkedJob?.employmentType || null,
      applicationUrl: serialized.linkedJob?.applicationUrl || null,
      isInternship,
      closesAt: serialized.linkedJob?.closesAt || null,
      createdAt: serialized.createdAt,
      creator: serialized.author,
      post: serialized,
    }
  })

  const standaloneEntries = standaloneJobs.map((job) => ({
    ...job,
    entryType: 'job',
  }))

  const combined = [...postEntries, ...standaloneEntries]
  if (!search) {
    combined.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  }

  const total = combined.length
  const paged = combined.slice((page - 1) * limit, page * limit)

  setNoStoreHeaders(res)
  res.json({
    data: paged,
    communityNotices: [],
    pagination: { page, limit, total, pages: total > 0 ? Math.ceil(total / limit) : 0 },
  })
}
