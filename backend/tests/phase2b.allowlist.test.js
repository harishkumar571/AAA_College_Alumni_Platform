import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { prisma } from '../src/config/database.js'
import { checkRegistrationAuthorization, markAllowlistRegistered } from '../src/services/allowlist.service.js'
import { hashPassword } from '../src/utils/password.js'
import { signAccessToken } from '../src/utils/tokens.js'

async function withTestServer(fn) {
  const testApp = createApp({ enableAdminPortal: true })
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

function adminOpts(jar, method = 'GET', bodyObj) {
  const cookieStr = Object.entries(jar).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ')
  const headers = {
    Origin: 'http://localhost:5175',
    Referer: 'http://localhost:5175/',
    Accept: 'application/json',
    ...(cookieStr ? { cookie: cookieStr } : {}),
  }
  if (method !== 'GET' && jar.adminCsrfToken) headers['x-csrf-token'] = jar.adminCsrfToken
  if (bodyObj !== undefined) headers['content-type'] = 'application/json'
  return { method, headers, ...(bodyObj !== undefined ? { body: JSON.stringify(bodyObj) } : {}) }
}

test('allowlist validation, role restriction, CSRF, and authorization checks work end-to-end', async () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
  const testAdminEmail = `test-admin-${suffix}@example.edu`
  const testStudentEmail = `AllowList.Student-${suffix}@AAACET.AC.IN`
  const normalizedStudentEmail = testStudentEmail.toLowerCase()
  const testAlumniEmail = `allowlist.alumni-${suffix}@example.com`
  const testPassword = 'TestAllowlistPass!123'
  const legacyUserEmail = `legacy-user-${suffix}@example.edu`

  const createdAdmin = await prisma.user.create({
    data: {
      name: 'Phase2B Test Admin',
      email: testAdminEmail,
      passwordHash: await hashPassword(testPassword),
      role: 'ADMIN',
      canPublish: true,
    },
  })

  const legacyUser = await prisma.user.create({
    data: {
      name: 'Legacy Member',
      email: legacyUserEmail,
      passwordHash: await hashPassword(testPassword),
      role: 'STUDENT',
      canPublish: false,
    },
  })

  const createdAllowlistIds = []

  try {
    await withTestServer(async (baseUrl) => {
      // 1. Unauthenticated access rejected
      const unauth = await fetch(`${baseUrl}/admin/allowlist`)
      assert.equal(unauth.status, 401)

      // 2. Non-admin member tokens rejected on allowlist endpoints
      for (const role of ['STUDENT', 'ALUMNI', 'STAFF']) {
        const memberToken = signAccessToken({ id: randomUUID(), role, alumniVerified: true }, randomUUID(), 'member')
        const denied = await fetch(`${baseUrl}/admin/allowlist`, {
          headers: { cookie: `accessToken=${memberToken}` },
        })
        assert.equal(denied.status, 401)

        const adminPortalAttempt = await fetch(`${baseUrl}/admin/allowlist`, {
          headers: { Authorization: `Bearer ${memberToken}` },
        })
        assert.equal(adminPortalAttempt.status, 401)
      }

      // 3. Sign in as isolated test ADMIN
      const csrfRes = await fetch(`${baseUrl}/admin/auth/csrf`, { headers: { Origin: 'http://localhost:5175' } })
      const adminJar = parseCookies(csrfRes)
      const loginRes = await fetch(`${baseUrl}/admin/auth/login`, adminOpts(adminJar, 'POST', {
        email: testAdminEmail,
        password: testPassword,
      }))
      assert.equal(loginRes.status, 200)
      Object.assign(adminJar, parseCookies(loginRes))

      // 4. CSRF protection on mutations
      const noCsrfGrant = await fetch(`${baseUrl}/admin/allowlist`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Origin: 'http://localhost:5175',
          cookie: `adminAccessToken=${adminJar.adminAccessToken}`,
        },
        body: JSON.stringify({ email: `nocsrf-${suffix}@example.edu`, role: 'STUDENT' }),
      })
      assert.equal(noCsrfGrant.status, 403)

      // 5. Invalid email & invalid role rejection
      const invalidEmail = await fetch(`${baseUrl}/admin/allowlist`, adminOpts(adminJar, 'POST', {
        email: 'not-an-email',
        role: 'STUDENT',
      }))
      assert.equal(invalidEmail.status, 400)

      for (const badRole of ['ADMIN', 'STAFF', 'MODERATOR']) {
        const invalidRole = await fetch(`${baseUrl}/admin/allowlist`, adminOpts(adminJar, 'POST', {
          email: `badrole-${suffix}@example.edu`,
          role: badRole,
        }))
        assert.equal(invalidRole.status, 400)
      }

      // 6. Grant STUDENT email access with mixed case + whitespace normalization
      const grantStudentRes = await fetch(`${baseUrl}/admin/allowlist`, adminOpts(adminJar, 'POST', {
        email: `  ${testStudentEmail}  `,
        role: 'STUDENT',
      }))
      assert.equal(grantStudentRes.status, 201)
      const grantStudentJson = await grantStudentRes.json()
      createdAllowlistIds.push(grantStudentJson.data.id)
      assert.equal(grantStudentJson.data.email, normalizedStudentEmail)
      assert.equal(grantStudentJson.data.assignedRole, 'STUDENT')
      assert.equal(grantStudentJson.data.status, 'ACTIVE')
      assert.equal(grantStudentJson.data.registrationStatus, 'AWAITING_REGISTRATION')
      assert.equal(grantStudentJson.data.grantedBy.id, createdAdmin.id)

      // 7. Grant ALUMNI email access
      const grantAlumniRes = await fetch(`${baseUrl}/admin/allowlist`, adminOpts(adminJar, 'POST', {
        email: testAlumniEmail,
        role: 'ALUMNI',
      }))
      assert.equal(grantAlumniRes.status, 201)
      const grantAlumniJson = await grantAlumniRes.json()
      createdAllowlistIds.push(grantAlumniJson.data.id)
      assert.equal(grantAlumniJson.data.assignedRole, 'ALUMNI')

      // 8. Duplicate & case-insensitive duplicate rejection
      const dupStudentRes = await fetch(`${baseUrl}/admin/allowlist`, adminOpts(adminJar, 'POST', {
        email: normalizedStudentEmail.toUpperCase(),
        role: 'ALUMNI',
      }))
      assert.equal(dupStudentRes.status, 409)

      // 9. Existing legacy user cannot be newly allowlisted
      const legacyGrantRes = await fetch(`${baseUrl}/admin/allowlist`, adminOpts(adminJar, 'POST', {
        email: legacyUserEmail.toUpperCase(),
        role: 'STUDENT',
      }))
      assert.equal(legacyGrantRes.status, 409)

      // 10. Search and filter queries
      const searchRes = await fetch(
        `${baseUrl}/admin/allowlist?search=${encodeURIComponent(normalizedStudentEmail)}&role=STUDENT&status=ACTIVE&registrationStatus=AWAITING_REGISTRATION`,
        adminOpts(adminJar),
      )
      assert.equal(searchRes.status, 200)
      const searchJson = await searchRes.json()
      assert.equal(searchJson.data.length, 1)
      assert.equal(searchJson.data[0].id, grantStudentJson.data.id)
      assert.ok(searchJson.summary.students >= 1)
      assert.ok(searchJson.summary.alumni >= 1)

      // 11. Role update before registration
      const rolePatchRes = await fetch(
        `${baseUrl}/admin/allowlist/${grantAlumniJson.data.id}/role`,
        adminOpts(adminJar, 'PATCH', { role: 'STUDENT' }),
      )
      assert.equal(rolePatchRes.status, 200)
      assert.equal((await rolePatchRes.json()).data.assignedRole, 'STUDENT')

      // Restore back to ALUMNI for metrics accuracy
      const roleBackRes = await fetch(
        `${baseUrl}/admin/allowlist/${grantAlumniJson.data.id}/role`,
        adminOpts(adminJar, 'PATCH', { role: 'ALUMNI' }),
      )
      assert.equal(roleBackRes.status, 200)

      // 12. Revoke and restore unused allowlist authorization
      const revokeRes = await fetch(
        `${baseUrl}/admin/allowlist/${grantStudentJson.data.id}/revoke`,
        adminOpts(adminJar, 'PATCH'),
      )
      assert.equal(revokeRes.status, 200)
      assert.equal((await revokeRes.json()).data.status, 'REVOKED')

      const authCheckRevoked = await checkRegistrationAuthorization(normalizedStudentEmail)
      assert.equal(authCheckRevoked.authorized, false)

      const restoreRes = await fetch(
        `${baseUrl}/admin/allowlist/${grantStudentJson.data.id}/restore`,
        adminOpts(adminJar, 'PATCH'),
      )
      assert.equal(restoreRes.status, 200)
      assert.equal((await restoreRes.json()).data.status, 'ACTIVE')

      const authCheckActive = await checkRegistrationAuthorization(testStudentEmail)
      assert.equal(authCheckActive.authorized, true)
      assert.equal(authCheckActive.assignedRole, 'STUDENT')

      // 13. Protection of already-registered allowlist entries (simulate Phase 2C claim on synthetic user)
      await prisma.$transaction(async (tx) => {
        await markAllowlistRegistered(
          { allowlistId: grantStudentJson.data.id, userId: legacyUser.id },
          tx,
        )
      })

      const revokeRegistered = await fetch(
        `${baseUrl}/admin/allowlist/${grantStudentJson.data.id}/revoke`,
        adminOpts(adminJar, 'PATCH'),
      )
      assert.equal(revokeRegistered.status, 409)

      const changeRegisteredRole = await fetch(
        `${baseUrl}/admin/allowlist/${grantStudentJson.data.id}/role`,
        adminOpts(adminJar, 'PATCH', { role: 'ALUMNI' }),
      )
      assert.equal(changeRegisteredRole.status, 409)

      const authCheckClaimed = await checkRegistrationAuthorization(normalizedStudentEmail)
      assert.equal(authCheckClaimed.authorized, false)

      // 14. Dashboard metrics reflect allowlist counts accurately
      const metricsRes = await fetch(`${baseUrl}/admin/metrics`, adminOpts(adminJar))
      assert.equal(metricsRes.status, 200)
      const metricsJson = await metricsRes.json()
      assert.ok(metricsJson.data.allowlist)
      assert.ok(metricsJson.data.allowlist.registered >= 1)
      assert.ok(metricsJson.data.allowlist.awaitingRegistration >= 1)

      // Ensure legacy user was never modified
      const untouchedLegacy = await prisma.user.findUnique({ where: { id: legacyUser.id } })
      assert.equal(untouchedLegacy.role, 'STUDENT')
      assert.equal(untouchedLegacy.email, legacyUserEmail)

      // 15. Clean up CSRF-protected logout
      const logoutRes = await fetch(`${baseUrl}/admin/auth/logout`, adminOpts(adminJar, 'POST'))
      assert.equal(logoutRes.status, 204)
    })
  } finally {
    // Delete ONLY records created by this test
    if (createdAllowlistIds.length) {
      await prisma.authorizedEmail.deleteMany({ where: { id: { in: createdAllowlistIds } } })
    }
    await prisma.user.deleteMany({ where: { id: { in: [createdAdmin.id, legacyUser.id] } } })
    await prisma.$disconnect()
  }
})
