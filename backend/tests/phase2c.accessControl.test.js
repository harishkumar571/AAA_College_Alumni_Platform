import assert from 'node:assert/strict'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { prisma } from '../src/config/database.js'
import { platformMetrics } from '../src/controllers/admin.controller.js'
import { hashPassword } from '../src/utils/password.js'

async function withTestServer(fn) {
  const testApp = createApp({ enableAdminPortal: true, openRegistration: false })
  const server = await new Promise((resolve) => {
    const instance = testApp.listen(0, '127.0.0.1', () => resolve(instance))
  })
  const { port } = server.address()
  try {
    await fn(`http://127.0.0.1:${port}/api`)
  } finally {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
  }
}

function parseCookies(res) {
  const jar = {}
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : []
  for (const line of raw) {
    const [pair] = line.split(';')
    const idx = pair.indexOf('=')
    if (idx > 0) jar[pair.slice(0, idx)] = decodeURIComponent(pair.slice(idx + 1))
  }
  return jar
}

function mergeCookies(jar, res) {
  Object.assign(jar, parseCookies(res))
}

function portalOpts(origin, csrfHeaderKey, jar, method = 'GET', bodyObj) {
  const cookieStr = Object.entries(jar).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ')
  const headers = {
    Origin: origin,
    Referer: `${origin}/`,
    Accept: 'application/json',
    ...(cookieStr ? { cookie: cookieStr } : {}),
  }
  if (method !== 'GET' && jar[csrfHeaderKey]) headers['x-csrf-token'] = jar[csrfHeaderKey]
  if (bodyObj !== undefined) headers['content-type'] = 'application/json'
  return { method, headers, ...(bodyObj !== undefined ? { body: JSON.stringify(bodyObj) } : {}) }
}

const adminOpts = (jar, method = 'GET', body) =>
  portalOpts('http://localhost:5175', 'adminCsrfToken', jar, method, body)

const memberOpts = (jar, method = 'GET', body) =>
  portalOpts('http://localhost:5173', 'csrfToken', jar, method, body)

test('Phase 2C member deny, restore, soft-delete, session invalidation, admin protection, and metrics', async () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
  const password = 'AccessControlPass!2026'
  const passwordHash = await hashPassword(password)

  const adminUser = await prisma.user.create({
    data: {
      name: 'Phase 2C Access Admin',
      email: `p2c-access-admin-${suffix}@example.edu`,
      passwordHash,
      role: 'ADMIN',
      canPublish: true,
    },
  })

  const staffUser = await prisma.user.create({
    data: {
      name: 'Phase 2C Staff Member',
      email: `p2c-access-staff-${suffix}@example.edu`,
      passwordHash,
      role: 'STAFF',
      canPublish: true,
    },
  })

  const studentUser = await prisma.user.create({
    data: {
      name: 'Phase 2C Allowlist Student',
      email: `p2c-access-student-${suffix}@aaacet.ac.in`,
      passwordHash,
      role: 'STUDENT',
      department: 'IT',
      canPublish: true,
    },
  })

  const alumniUser = await prisma.user.create({
    data: {
      name: 'Phase 2C Allowlist Alumni',
      email: `p2c-access-alumni-${suffix}@aaacet.ac.in`,
      passwordHash,
      role: 'ALUMNI',
      department: 'EEE',
      alumniVerified: true,
      canPublish: true,
    },
  })

  const legacyUser = await prisma.user.create({
    data: {
      name: 'Phase 2C Legacy Member',
      email: `p2c-legacy-${suffix}@example.edu`,
      passwordHash,
      role: 'STUDENT',
    },
  })

  const studentAllowlist = await prisma.authorizedEmail.create({
    data: {
      email: studentUser.email,
      assignedRole: 'STUDENT',
      status: 'ACTIVE',
      grantedById: adminUser.id,
      registeredUserId: studentUser.id,
      registeredAt: new Date(),
    },
  })

  const alumniAllowlist = await prisma.authorizedEmail.create({
    data: {
      email: alumniUser.email,
      assignedRole: 'ALUMNI',
      status: 'ACTIVE',
      grantedById: adminUser.id,
      registeredUserId: alumniUser.id,
      registeredAt: new Date(),
    },
  })

  // Seed historical post & comment on alumni account to verify soft-delete preservation
  const historicalPost = await prisma.post.create({
    data: {
      authorId: alumniUser.id,
      title: 'Historical Alumni Post',
      body: 'This post must be preserved after soft delete.',
      category: 'NORMAL',
    },
  })
  const historicalComment = await prisma.comment.create({
    data: {
      postId: historicalPost.id,
      authorId: studentUser.id,
      body: 'Preserved comment record.',
    },
  })

  const testUserIds = [adminUser.id, staffUser.id, studentUser.id, alumniUser.id, legacyUser.id]

  try {
    await withTestServer(async (baseUrl) => {
      // 1. Admin portal login
      const adminJar = {}
      const adminCsrf = await fetch(`${baseUrl}/admin/auth/csrf`, adminOpts(adminJar, 'GET'))
      mergeCookies(adminJar, adminCsrf)

      const adminLogin = await fetch(
        `${baseUrl}/admin/auth/login`,
        adminOpts(adminJar, 'POST', { email: adminUser.email, password }),
      )
      mergeCookies(adminJar, adminLogin)
      assert.equal(adminLogin.status, 200)

      // 2. Member logins (student + alumni)
      const studentJar = {}
      mergeCookies(studentJar, await fetch(`${baseUrl}/auth/csrf`, memberOpts(studentJar, 'GET')))
      const studentLogin = await fetch(
        `${baseUrl}/auth/login`,
        memberOpts(studentJar, 'POST', { email: studentUser.email, password }),
      )
      mergeCookies(studentJar, studentLogin)
      assert.equal(studentLogin.status, 200)

      const alumniJar = {}
      mergeCookies(alumniJar, await fetch(`${baseUrl}/auth/csrf`, memberOpts(alumniJar, 'GET')))
      const alumniLogin = await fetch(
        `${baseUrl}/auth/login`,
        memberOpts(alumniJar, 'POST', { email: alumniUser.email, password }),
      )
      mergeCookies(alumniJar, alumniLogin)
      assert.equal(alumniLogin.status, 200)

      // 3. Unauthorized member calls to admin member APIs rejected + CSRF check
      const memberOnAdmin = await fetch(`${baseUrl}/admin/members/${studentUser.id}`, memberOpts(studentJar, 'GET'))
      assert.equal(memberOnAdmin.status, 401)

      const missingCsrfDeny = await fetch(
        `${baseUrl}/admin/members/${studentUser.id}/deny`,
        {
          method: 'PATCH',
          headers: {
            Origin: 'http://localhost:5175',
            'content-type': 'application/json',
            cookie: `adminAccessToken=${encodeURIComponent(adminJar.adminAccessToken)}`,
          },
          body: JSON.stringify({ reason: 'Missing CSRF header check' }),
        },
      )
      assert.equal(missingCsrfDeny.status, 403)

      // 4. Protect ADMIN and STAFF accounts from deny or soft-delete
      for (const protectedId of [adminUser.id, staffUser.id]) {
        const denyProtected = await fetch(
          `${baseUrl}/admin/members/${protectedId}/deny`,
          adminOpts(adminJar, 'PATCH', { reason: 'Should not deny privileged account' }),
        )
        assert.equal(denyProtected.status, 403)

        const deleteProtected = await fetch(
          `${baseUrl}/admin/members/${protectedId}/delete`,
          adminOpts(adminJar, 'PATCH', { reason: 'Should not delete privileged account' }),
        )
        assert.equal(deleteProtected.status, 403)
      }

      // 5. Inspect member profile detail (Allowlist vs Legacy origin)
      const studentDetailRes = await fetch(`${baseUrl}/admin/members/${studentUser.id}`, adminOpts(adminJar, 'GET'))
      assert.equal(studentDetailRes.status, 200)
      const studentDetail = (await studentDetailRes.json()).data
      assert.equal(studentDetail.accountOrigin, 'ALLOWLIST')

      const legacyDetailRes = await fetch(`${baseUrl}/admin/members/${legacyUser.id}`, adminOpts(adminJar, 'GET'))
      assert.equal(legacyDetailRes.status, 200)
      const legacyDetail = (await legacyDetailRes.json()).data
      assert.equal(legacyDetail.accountOrigin, 'LEGACY')

      // 6. Deny Student Access -> immediate session & token invalidation + login rejection
      const oldStudentJar = { ...studentJar }
      const denyRes = await fetch(
        `${baseUrl}/admin/members/${studentUser.id}/deny`,
        adminOpts(adminJar, 'PATCH', { reason: 'Code of conduct suspension test' }),
      )
      assert.equal(denyRes.status, 200)

      // Existing access token rejected immediately on protected routes (session revoked)
      const deniedPostsRes = await fetch(`${baseUrl}/posts`, memberOpts(oldStudentJar, 'GET'))
      assert.equal(deniedPostsRes.status, 401)

      const deniedCreateRes = await fetch(
        `${baseUrl}/posts`,
        memberOpts(oldStudentJar, 'POST', { title: 'Blocked', body: 'Blocked content here.' }),
      )
      assert.equal(deniedCreateRes.status, 401)

      // Existing refresh token rejected immediately (session revoked)
      const deniedRefreshRes = await fetch(`${baseUrl}/auth/refresh`, memberOpts(oldStudentJar, 'POST'))
      assert.equal(deniedRefreshRes.status, 401)

      // Denied user cannot log in
      const deniedLoginRes = await fetch(
        `${baseUrl}/auth/login`,
        memberOpts(oldStudentJar, 'POST', { email: studentUser.email, password }),
      )
      assert.equal(deniedLoginRes.status, 403)

      // 7. Restore Student Access -> old tokens STAY invalid; fresh login succeeds
      const restoreRes = await fetch(
        `${baseUrl}/admin/members/${studentUser.id}/restore`,
        adminOpts(adminJar, 'PATCH'),
      )
      assert.equal(restoreRes.status, 200)

      const oldTokenAfterRestore = await fetch(`${baseUrl}/posts`, memberOpts(oldStudentJar, 'GET'))
      assert.equal(oldTokenAfterRestore.status, 401)

      const oldRefreshAfterRestore = await fetch(`${baseUrl}/auth/refresh`, memberOpts(oldStudentJar, 'POST'))
      assert.equal(oldRefreshAfterRestore.status, 401)

      const freshStudentJar = { csrfToken: oldStudentJar.csrfToken }
      const freshLoginRes = await fetch(
        `${baseUrl}/auth/login`,
        memberOpts(freshStudentJar, 'POST', { email: studentUser.email, password }),
      )
      mergeCookies(freshStudentJar, freshLoginRes)
      assert.equal(freshLoginRes.status, 200)

      const activePostsRes = await fetch(`${baseUrl}/posts`, memberOpts(freshStudentJar, 'GET'))
      assert.equal(activePostsRes.status, 200)

      // 8. Soft-Delete Alumni Account -> revokes session, blocks login & restore, preserves historical data
      const deleteAlumniRes = await fetch(
        `${baseUrl}/admin/members/${alumniUser.id}/delete`,
        adminOpts(adminJar, 'PATCH', { reason: 'Graduated archive soft-delete verification' }),
      )
      assert.equal(deleteAlumniRes.status, 200)

      const deletedTokenUse = await fetch(`${baseUrl}/posts`, memberOpts(alumniJar, 'GET'))
      assert.equal(deletedTokenUse.status, 401)

      const deletedLoginAttempt = await fetch(
        `${baseUrl}/auth/login`,
        memberOpts(alumniJar, 'POST', { email: alumniUser.email, password }),
      )
      assert.equal(deletedLoginAttempt.status, 403)

      const restoreDeletedAttempt = await fetch(
        `${baseUrl}/admin/members/${alumniUser.id}/restore`,
        adminOpts(adminJar, 'PATCH'),
      )
      assert.equal(restoreDeletedAttempt.status, 409)

      // Re-registration and re-granting deleted email rejected
      const reRegisterEligibility = await fetch(
        `${baseUrl}/auth/registration/check-eligibility`,
        memberOpts(freshStudentJar, 'POST', { email: alumniUser.email }),
      )
      assert.equal(reRegisterEligibility.status, 403)

      const reGrantAllowlist = await fetch(
        `${baseUrl}/admin/allowlist`,
        adminOpts(adminJar, 'POST', { email: alumniUser.email, role: 'ALUMNI' }),
      )
      assert.equal(reGrantAllowlist.status, 409)

      // Soft-deleted user excluded from directory search & profile endpoint, while historical posts/comments preserved in DB
      const dirRes = await fetch(
        `${baseUrl}/public/alumni?search=${encodeURIComponent(alumniUser.name)}`,
        memberOpts(freshStudentJar, 'GET'),
      )
      assert.equal(dirRes.status, 200)
      const dirBody = await dirRes.json()
      assert.equal(dirBody.data.some((u) => u.id === alumniUser.id), false)

      const deletedProfileRes = await fetch(`${baseUrl}/profiles/${alumniUser.id}`, memberOpts(freshStudentJar, 'GET'))
      assert.equal(deletedProfileRes.status, 404)

      const preservedPost = await prisma.post.findUnique({ where: { id: historicalPost.id } })
      const preservedComment = await prisma.comment.findUnique({ where: { id: historicalComment.id } })
      assert.ok(preservedPost)
      assert.ok(preservedComment)

      // 9. Dashboard metrics endpoint reflects allowlist + access control breakdown
      const metricsRes = await fetch(`${baseUrl}/admin/metrics`, adminOpts(adminJar, 'GET'))
      assert.equal(metricsRes.status, 200)
      const metrics = (await metricsRes.json()).data

      assert.ok(Number.isInteger(metrics.registeredMembers) && metrics.registeredMembers >= 3)
      assert.ok(Number.isInteger(metrics.students) && metrics.students >= 1)
      assert.ok(Number.isInteger(metrics.alumni))
      assert.ok(Number.isInteger(metrics.deniedMembers))
      assert.ok(metrics.deletedMembers >= 1)
      assert.ok(metrics.legacyAccounts >= 1)
      assert.ok(metrics.allowlist.registered >= 2)
    })
  } finally {
    await prisma.comment.deleteMany({ where: { id: historicalComment.id } })
    await prisma.post.deleteMany({ where: { id: historicalPost.id } })
    await prisma.authorizedEmail.deleteMany({ where: { id: { in: [studentAllowlist.id, alumniAllowlist.id] } } })
    await prisma.authSession.deleteMany({ where: { userId: { in: testUserIds } } })
    await prisma.user.deleteMany({ where: { id: { in: testUserIds } } })
  }
})

test('platformMetrics distinguishes active, denied, deleted, legacy, and allowlist counts accurately', async (t) => {
  const userQueries = []
  const prevUser = Object.getOwnPropertyDescriptor(prisma, 'user')
  const prevPost = Object.getOwnPropertyDescriptor(prisma, 'post')
  const prevJob = Object.getOwnPropertyDescriptor(prisma, 'job')
  const prevEvent = Object.getOwnPropertyDescriptor(prisma, 'event')
  const prevModeration = Object.getOwnPropertyDescriptor(prisma, 'report')
  const prevPerm = Object.getOwnPropertyDescriptor(prisma, 'permissionRequest')
  const prevAllow = Object.getOwnPropertyDescriptor(prisma, 'authorizedEmail')

  t.after(() => {
    for (const [k, d] of [
      ['user', prevUser],
      ['post', prevPost],
      ['job', prevJob],
      ['event', prevEvent],
      ['report', prevModeration],
      ['permissionRequest', prevPerm],
      ['authorizedEmail', prevAllow],
    ]) {
      if (d) Object.defineProperty(prisma, k, d)
    }
  })

  Object.defineProperty(prisma, 'user', {
    configurable: true,
    value: {
      count: async ({ where } = {}) => {
        userQueries.push(where)
        if (where.role === 'STUDENT' && where.accountStatus === 'ACTIVE') return 14
        if (where.role === 'ALUMNI' && where.alumniVerified === true && where.accountStatus === 'ACTIVE') return 9
        if (where.role === 'ALUMNI' && where.alumniVerified === false && where.accountStatus === 'ACTIVE') return 2
        if (where.accountStatus === 'DENIED') return 3
        if (where.accountStatus === 'DELETED') return 4
        if (where.allowlistEntry === null) return 6
        if (Array.isArray(where.role?.in) && where.role.in.includes('STAFF')) return 5
        if (where.role === 'ADMIN') return 1
        if (Array.isArray(where.role?.in) && where.role.in.includes('STUDENT')) return 32
        return 0
      },
    },
  })
  Object.defineProperty(prisma, 'post', { configurable: true, value: { count: async () => 18 } })
  Object.defineProperty(prisma, 'job', { configurable: true, value: { count: async () => 7 } })
  Object.defineProperty(prisma, 'event', { configurable: true, value: { count: async () => 3 } })
  Object.defineProperty(prisma, 'report', { configurable: true, value: { count: async () => 1 } })
  Object.defineProperty(prisma, 'permissionRequest', { configurable: true, value: { count: async () => 2 } })
  Object.defineProperty(prisma, 'authorizedEmail', {
    configurable: true,
    value: {
      count: async ({ where } = {}) => {
        if (!where) return 20
        if (where.status === 'ACTIVE' && where.assignedRole === 'STUDENT') return 11
        if (where.status === 'ACTIVE' && where.assignedRole === 'ALUMNI') return 7
        if (where.status === 'ACTIVE' && where.registeredUserId === null) return 8
        if (where.status === 'ACTIVE') return 18
        if (where.status === 'REVOKED') return 2
        if (where.registeredUserId?.not === null) return 10
        return 0
      },
    },
  })

  let payload
  await platformMetrics({}, { json: (data) => { payload = data } })
  assert.equal(payload.data.students, 14)
  assert.equal(payload.data.alumni, 9)
  assert.equal(payload.data.unverifiedAlumni, 2)
  assert.equal(payload.data.deniedMembers, 3)
  assert.equal(payload.data.deletedMembers, 4)
  assert.equal(payload.data.legacyAccounts, 6)
  assert.equal(payload.data.registeredMembers, 32)
  assert.equal(payload.data.allowlist.students, 11)
  assert.equal(payload.data.allowlist.alumni, 7)
  assert.equal(payload.data.allowlist.awaitingRegistration, 8)
  assert.equal(payload.data.allowlist.registered, 10)
  assert.ok(userQueries.some((w) => w.allowlistEntry === null))
})
