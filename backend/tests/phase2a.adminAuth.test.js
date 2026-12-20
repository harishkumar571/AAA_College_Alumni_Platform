import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { prisma } from '../src/config/database.js'
import { hashPassword } from '../src/utils/password.js'
import { signAccessToken, signRefreshToken } from '../src/utils/tokens.js'

const adminId = randomUUID()
const studentId = randomUUID()
const alumniId = randomUUID()
const sessionId = randomUUID()
const csrfToken = 'b'.repeat(64)
const digest = (value) => createHash('sha256').update(value).digest('hex')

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
  const testApp = createApp({ enableAdminPortal: true })
  const server = await new Promise((resolve) => {
    const instance = testApp.listen(0, '127.0.0.1', () => resolve(instance))
  })
  const { port } = server.address()
  try {
    await fn(`http://127.0.0.1:${port}`)
  } finally {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
  }
}

test('CORS allows localhost:5173 and localhost:5175 and blocks untrusted origins', async () => {
  await withTestServer(async (baseUrl) => {
    const okMember = await fetch(`${baseUrl}/api/health`, { headers: { Origin: 'http://localhost:5173' } })
    assert.equal(okMember.headers.get('access-control-allow-origin'), 'http://localhost:5173')

    const okAdmin = await fetch(`${baseUrl}/api/health`, { headers: { Origin: 'http://localhost:5175' } })
    assert.equal(okAdmin.headers.get('access-control-allow-origin'), 'http://localhost:5175')

    const blocked = await fetch(`${baseUrl}/api/health`, { headers: { Origin: 'http://localhost:5174' } })
    assert.equal(blocked.headers.get('access-control-allow-origin'), null)
  })
})

test('admin login enforces ADMIN role, CSRF, scoped cookies, and generic error messages', async (t) => {
  const validHash = await hashPassword('StrongAdminPass!123')
  const usersByEmail = new Map([
    ['admin@example.edu', { id: adminId, email: 'admin@example.edu', name: 'Admin', role: 'ADMIN', passwordHash: validHash, createdAt: new Date() }],
    ['student@example.edu', { id: studentId, email: 'student@example.edu', name: 'Student', role: 'STUDENT', passwordHash: validHash, createdAt: new Date() }],
    ['alumni@example.edu', { id: alumniId, email: 'alumni@example.edu', name: 'Alumni', role: 'ALUMNI', passwordHash: validHash, createdAt: new Date() }],
  ])

  stubPrisma(t, {
    user: {
      findUnique: async ({ where }) => usersByEmail.get(where.email) ?? null,
    },
    authSession: {
      create: async ({ data }) => data,
    },
  })

  await withTestServer(async (baseUrl) => {
    const noCsrf = await fetch(`${baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', Origin: 'http://localhost:5175' },
      body: JSON.stringify({ email: 'admin@example.edu', password: 'StrongAdminPass!123' }),
    })
    assert.equal(noCsrf.status, 403)

    for (const nonAdminEmail of ['student@example.edu', 'alumni@example.edu', 'unknown@example.edu']) {
      const denied = await fetch(`${baseUrl}/api/admin/auth/login`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Origin: 'http://localhost:5175',
          cookie: `adminCsrfToken=${csrfToken}`,
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({ email: nonAdminEmail, password: 'StrongAdminPass!123' }),
      })
      assert.equal(denied.status, 401)
      const body = await denied.json()
      assert.equal(body.error, 'Invalid email or password')
      assert.equal(denied.headers.getSetCookie().length, 0)
    }

    const ok = await fetch(`${baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Origin: 'http://localhost:5175',
        cookie: `adminCsrfToken=${csrfToken}`,
        'x-csrf-token': csrfToken,
      },
      body: JSON.stringify({ email: 'admin@example.edu', password: 'StrongAdminPass!123' }),
    })
    assert.equal(ok.status, 200)
    const setCookies = ok.headers.getSetCookie()
    assert.ok(setCookies.some((c) => c.startsWith('adminAccessToken=') && c.includes('HttpOnly') && c.includes('Path=/api/admin')))
    assert.ok(setCookies.some((c) => c.startsWith('adminRefreshToken=') && c.includes('HttpOnly') && c.includes('Path=/api/admin/auth')))
    assert.ok(setCookies.some((c) => c.startsWith('adminCsrfToken=')))
  })
})

test('session isolation blocks member tokens on admin portal and admin tokens on member APIs', async (t) => {
  const activeSession = {
    id: sessionId,
    userId: adminId,
    tokenHash: digest(signRefreshToken(adminId, sessionId, 'admin')),
    expiresAt: new Date(Date.now() + 60_000),
    revokedAt: null,
    user: { id: adminId, email: 'admin@example.edu', name: 'Admin', role: 'ADMIN', createdAt: new Date() },
  }

  const studentSid = randomUUID()
  const alumniSid = randomUUID()
  const sessions = {
    [sessionId]: activeSession,
    [studentSid]: {
      id: studentSid,
      userId: studentId,
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      user: { id: studentId, role: 'STUDENT', alumniVerified: false, accountStatus: 'ACTIVE' },
    },
    [alumniSid]: {
      id: alumniSid,
      userId: alumniId,
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      user: { id: alumniId, role: 'ALUMNI', alumniVerified: true, accountStatus: 'ACTIVE' },
    },
  }

  stubPrisma(t, {
    authSession: {
      findUnique: async ({ where }) => sessions[where.id] ?? null,
    },
  })

  const studentMemberToken = signAccessToken({ id: studentId, role: 'STUDENT', alumniVerified: false }, studentSid, 'member')
  const alumniMemberToken = signAccessToken({ id: alumniId, role: 'ALUMNI', alumniVerified: true }, alumniSid, 'member')
  const adminPortalToken = signAccessToken({ id: adminId, role: 'ADMIN', alumniVerified: false }, sessionId, 'admin')

  await withTestServer(async (baseUrl) => {
    // Student & alumni member cookies rejected on admin APIs
    for (const token of [studentMemberToken, alumniMemberToken]) {
      const from5175 = await fetch(`${baseUrl}/api/admin/metrics`, {
        headers: { Origin: 'http://localhost:5175', cookie: `accessToken=${token}` },
      })
      assert.equal(from5175.status, 401)

      const direct = await fetch(`${baseUrl}/api/admin/metrics`, {
        headers: { cookie: `accessToken=${token}` },
      })
      assert.equal(direct.status, 403)
    }

    // Member token rejected on /api/admin/auth/me even as Bearer
    const memberOnAdminMe = await fetch(`${baseUrl}/api/admin/auth/me`, {
      headers: { Authorization: `Bearer ${studentMemberToken}` },
    })
    assert.equal(memberOnAdminMe.status, 401)

    // Admin portal token rejected on member endpoints
    const adminOnMemberAuth = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${adminPortalToken}` },
    })
    assert.equal(adminOnMemberAuth.status, 401)

    const adminOnPosts = await fetch(`${baseUrl}/api/posts`, {
      headers: { Authorization: `Bearer ${adminPortalToken}` },
    })
    assert.equal(adminOnPosts.status, 401)
  })
})
