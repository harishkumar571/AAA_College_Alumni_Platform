import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import app from '../src/app.js'
import { prisma } from '../src/config/database.js'
import { listPosts, toggleLike } from '../src/controllers/posts.controller.js'
import { signAccessToken } from '../src/utils/tokens.js'
import { isHttpUrl } from '../src/utils/validation.js'

const userId = randomUUID()
const otherUserId = randomUUID()
const postId = randomUUID()
const csrfToken = 'a'.repeat(64)

function authHeaders(withCsrf = true) {
  const token = signAccessToken({ id: userId, role: 'ALUMNI', alumniVerified: true }, randomUUID())
  const cookies = [`accessToken=${token}`]
  const headers = {}
  if (withCsrf) {
    cookies.push(`csrfToken=${csrfToken}`)
    headers['x-csrf-token'] = csrfToken
  }
  headers.cookie = cookies.join('; ')
  return headers
}

function activeAuthSessionStub() {
  return {
    findUnique: async ({ where }) => ({
      id: where.id,
      userId,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: userId, role: 'ALUMNI', alumniVerified: true, accountStatus: 'ACTIVE' },
    }),
  }
}

function stubPrisma(t, overrides) {
  for (const [key, value] of Object.entries(overrides)) {
    const hadOwn = Object.hasOwn(prisma, key)
    const prev = hadOwn ? Object.getOwnPropertyDescriptor(prisma, key) : null
    Object.defineProperty(prisma, key, { value, configurable: true, writable: true })
    t.after(() => {
      if (hadOwn && prev) Object.defineProperty(prisma, key, prev)
      else delete prisma[key]
    })
  }
}

async function withTestServer(fn) {
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance))
  })
  const { port } = server.address()
  try {
    await fn(`http://127.0.0.1:${port}`)
  } finally {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
  }
}

test('isHttpUrl accepts only http and https protocols', () => {
  assert.equal(isHttpUrl('https://alumni.example.edu/profile'), true)
  assert.equal(isHttpUrl('http://localhost:5173'), true)
  assert.equal(isHttpUrl('javascript:alert(1)'), false)
  assert.equal(isHttpUrl('data:text/html,<script>alert(1)</script>'), false)
  assert.equal(isHttpUrl('ftp://files.example.edu/a.png'), false)
  assert.equal(isHttpUrl('not-a-url'), false)
})

test('toggleLike selects authorId, notifies post author atomically, and avoids self-notifications', async (t) => {
  let selectedFields
  let createdNotification = null
  let createdLike = null
  let postAuthorId = otherUserId
  let existingLike = null
  let deletedWhere = null
  let txError = null

  stubPrisma(t, {
    post: {
      findUnique: async ({ select }) => {
        selectedFields = select
        return { id: postId, authorId: postAuthorId, isModerated: false }
      },
    },
    like: {
      findUnique: async () => existingLike,
      deleteMany: async ({ where }) => {
        deletedWhere = where
        return { count: 1 }
      },
    },
    $transaction: async (callback) => {
      if (txError) throw txError
      return callback({
        like: {
          create: async ({ data }) => {
            createdLike = data
            return { id: randomUUID(), ...data }
          },
        },
        notification: {
          create: async ({ data }) => {
            createdNotification = data
            return { id: randomUUID(), ...data }
          },
        },
      })
    },
  })

  let responsePayload
  const res = { json: (body) => { responsePayload = body } }
  await toggleLike({ params: { postId }, user: { sub: userId } }, res)

  assert.equal(selectedFields.authorId, true)
  assert.deepEqual(createdLike, { postId, userId })
  assert.deepEqual(createdNotification, {
    recipientId: otherUserId,
    actorId: userId,
    type: 'POST_INTERACTION',
    message: 'liked your post',
  })
  assert.deepEqual(responsePayload, { data: { liked: true } })

  // Self-like must not create a notification
  createdNotification = null
  postAuthorId = userId
  await toggleLike({ params: { postId }, user: { sub: userId } }, res)
  assert.equal(createdNotification, null)
  assert.deepEqual(responsePayload, { data: { liked: true } })

  // Unlike removes existing like without notification
  existingLike = { id: randomUUID(), postId, userId }
  await toggleLike({ params: { postId }, user: { sub: userId } }, res)
  assert.deepEqual(deletedWhere, { postId, userId })
  assert.deepEqual(responsePayload, { data: { liked: false } })

  // Duplicate concurrent like (P2002) resolves cleanly without 500
  existingLike = null
  const duplicate = new Error('Unique constraint failed')
  duplicate.code = 'P2002'
  txError = duplicate
  await toggleLike({ params: { postId }, user: { sub: userId } }, res)
  assert.deepEqual(responsePayload, { data: { liked: true } })
})

test('listPosts rejects invalid category query with 400 and accepts valid PostCategory values', async (t) => {
  await assert.rejects(
    () => listPosts({ query: { category: 'NOT_A_CATEGORY' }, user: { sub: userId } }, { json: () => {} }),
    (error) => error.statusCode === 400 && error.message === 'Invalid post category',
  )

  stubPrisma(t, {
    authSession: activeAuthSessionStub(),
    post: {
      findMany: async () => [],
      count: async () => 0,
    },
  })

  await withTestServer(async (baseUrl) => {
    const badRes = await fetch(`${baseUrl}/api/posts?category=INVALID`, { headers: authHeaders(false) })
    assert.equal(badRes.status, 400)

    const validRes = await fetch(`${baseUrl}/api/posts?category=JOB`, { headers: authHeaders(false) })
    assert.equal(validRes.status, 200)

    const emptyRes = await fetch(`${baseUrl}/api/posts?category=`, { headers: authHeaders(false) })
    assert.equal(emptyRes.status, 200)
  })
})

test('POST /api/media/images requires CSRF token before processing uploads', async (t) => {
  stubPrisma(t, {
    authSession: activeAuthSessionStub(),
  })

  await withTestServer(async (baseUrl) => {
    const missingCsrf = await fetch(`${baseUrl}/api/media/images`, {
      method: 'POST',
      headers: authHeaders(false),
    })
    assert.equal(missingCsrf.status, 403)

    const withCsrfNoFile = await fetch(`${baseUrl}/api/media/images`, {
      method: 'POST',
      headers: authHeaders(true),
    })
    assert.equal(withCsrfNoFile.status, 400)
  })
})

test('profile, event, and job routes allow only http/https URLs while keeping fields optional', async (t) => {
  stubPrisma(t, {
    authSession: activeAuthSessionStub(),
    user: {
      update: async ({ data }) => ({ id: userId, ...data }),
      findUnique: async () => ({ role: 'ALUMNI', alumniVerified: true, canPublish: true }),
    },
    event: {
      create: async ({ data }) => ({ id: randomUUID(), ...data }),
    },
    job: {
      create: async ({ data }) => ({ id: randomUUID(), ...data }),
    },
  })

  await withTestServer(async (baseUrl) => {
    const jsonHeaders = { ...authHeaders(true), 'content-type': 'application/json' }

    const badProfile = await fetch(`${baseUrl}/api/profiles/me`, {
      method: 'PATCH',
      headers: jsonHeaders,
      body: JSON.stringify({ website: 'javascript:alert(1)' }),
    })
    assert.equal(badProfile.status, 400)

    const okProfile = await fetch(`${baseUrl}/api/profiles/me`, {
      method: 'PATCH',
      headers: jsonHeaders,
      body: JSON.stringify({ website: 'https://alumni.example.edu', coverImageUrl: null }),
    })
    assert.equal(okProfile.status, 200)

    const badEvent = await fetch(`${baseUrl}/api/events`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        title: 'Alumni Meetup',
        description: 'Annual college alumni networking meetup.',
        startsAt: '2027-01-15T10:00:00.000Z',
        registrationUrl: 'javascript:alert(1)',
      }),
    })
    assert.equal(badEvent.status, 400)

    const okEvent = await fetch(`${baseUrl}/api/events`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        title: 'Alumni Meetup',
        description: 'Annual college alumni networking meetup.',
        startsAt: '2027-01-15T10:00:00.000Z',
      }),
    })
    assert.equal(okEvent.status, 201)

    const badJob = await fetch(`${baseUrl}/api/jobs`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        title: 'Junior Engineer',
        company: 'Acme Corp',
        description: 'Full-time software role for recent graduates.',
        applicationUrl: 'data:text/html,evil',
      }),
    })
    assert.equal(badJob.status, 400)

    const okJob = await fetch(`${baseUrl}/api/jobs`, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify({
        title: 'Junior Engineer',
        company: 'Acme Corp',
        description: 'Full-time software role for recent graduates.',
        applicationUrl: 'http://careers.example.com/apply',
      }),
    })
    assert.equal(okJob.status, 201)
  })
})
