import assert from 'node:assert/strict'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { env } from '../src/config/env.js'
import { prisma } from '../src/config/database.js'
import { setDevOtpObserver } from '../src/services/email.service.js'
import { requestRegistrationOtp, verifyRegistrationOtp } from '../src/services/registrationVerification.service.js'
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

function memberOpts(jar, method = 'GET', bodyObj) {
  const cookieStr = Object.entries(jar).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ')
  const headers = {
    Origin: 'http://localhost:5173',
    Referer: 'http://localhost:5173/',
    Accept: 'application/json',
    ...(cookieStr ? { cookie: cookieStr } : {}),
  }
  if (method !== 'GET' && jar.csrfToken) headers['x-csrf-token'] = jar.csrfToken
  if (bodyObj !== undefined) headers['content-type'] = 'application/json'
  return { method, headers, ...(bodyObj !== undefined ? { body: JSON.stringify(bodyObj) } : {}) }
}

async function fetchMemberCsrf(baseUrl, jar) {
  const res = await fetch(`${baseUrl}/auth/csrf`, memberOpts(jar, 'GET'))
  mergeCookies(jar, res)
  return res
}

test('Phase 2C allowlist registration, OTP verification, role enforcement, concurrency, and auto alumni authorization', async (t) => {
  const prevBypass = env.ALLOW_DEV_REGISTRATION_WITHOUT_OTP
  env.ALLOW_DEV_REGISTRATION_WITHOUT_OTP = false
  t.after(() => {
    env.ALLOW_DEV_REGISTRATION_WITHOUT_OTP = prevBypass
  })

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
  const password = 'ValidMemberPass!2026'
  const adminEmail = `p2c-reg-admin-${suffix}@example.edu`
  const studentEmail = `P2C.Student-${suffix}@aaacet.ac.in`.toLowerCase()
  const alumniEmail = `p2c.alumni-${suffix}@aaacet.ac.in`
  const revokedEmail = `p2c.revoked-${suffix}@aaacet.ac.in`
  const concurrentEmail = `p2c.concurrent-${suffix}@aaacet.ac.in`
  const expiredOtpEmail = `p2c.expired-${suffix}@aaacet.ac.in`
  const unauthorizedEmail = `p2c.unlisted-${suffix}@example.com`

  const capturedOtps = new Map()
  setDevOtpObserver(({ email, code }) => {
    capturedOtps.set(email.toLowerCase(), code)
  })
  t.after(() => setDevOtpObserver(null))

  const adminUser = await prisma.user.create({
    data: {
      name: 'Phase 2C Test Admin',
      email: adminEmail,
      passwordHash: await hashPassword(password),
      role: 'ADMIN',
      canPublish: true,
    },
  })

  const allowlistRows = await Promise.all([
    prisma.authorizedEmail.create({
      data: { email: studentEmail, assignedRole: 'STUDENT', status: 'ACTIVE', grantedById: adminUser.id },
    }),
    prisma.authorizedEmail.create({
      data: { email: alumniEmail, assignedRole: 'ALUMNI', status: 'ACTIVE', grantedById: adminUser.id },
    }),
    prisma.authorizedEmail.create({
      data: {
        email: revokedEmail,
        assignedRole: 'STUDENT',
        status: 'REVOKED',
        revokedAt: new Date(),
        revokedById: adminUser.id,
        grantedById: adminUser.id,
      },
    }),
    prisma.authorizedEmail.create({
      data: { email: concurrentEmail, assignedRole: 'STUDENT', status: 'ACTIVE', grantedById: adminUser.id },
    }),
    prisma.authorizedEmail.create({
      data: { email: expiredOtpEmail, assignedRole: 'ALUMNI', status: 'ACTIVE', grantedById: adminUser.id },
    }),
  ])

  const createdEmails = [studentEmail, alumniEmail, revokedEmail, concurrentEmail, expiredOtpEmail, adminEmail]

  try {
    await withTestServer(async (baseUrl) => {
      const jar = {}
      await fetchMemberCsrf(baseUrl, jar)

      // 1. Unauthorized email rejected
      const unauthOtp = await fetch(
        `${baseUrl}/auth/registration/request-otp`,
        memberOpts(jar, 'POST', { email: unauthorizedEmail }),
      )
      assert.equal(unauthOtp.status, 403)

      // 2. Revoked email rejected
      const revokedOtp = await fetch(
        `${baseUrl}/auth/registration/request-otp`,
        memberOpts(jar, 'POST', { email: revokedEmail }),
      )
      assert.equal(revokedOtp.status, 403)

      // 3. Registration without email verification rejected
      const unverifiedReg = await fetch(
        `${baseUrl}/auth/register`,
        memberOpts(jar, 'POST', {
          email: studentEmail,
          name: 'Unverified Attempt',
          password,
          verificationToken: 'f'.repeat(64),
        }),
      )
      assert.equal(unverifiedReg.status, 403)

      // 4. Invalid OTP, expiration, and attempt limits
      const expReq = await fetch(
        `${baseUrl}/auth/registration/request-otp`,
        memberOpts(jar, 'POST', { email: expiredOtpEmail }),
      )
      assert.equal(expReq.status, 200)

      // Wrong OTP code increments attempts until maxAttempts (5), then 6th locks with 429
      for (let i = 0; i < 5; i += 1) {
        const badVerify = await fetch(
          `${baseUrl}/auth/registration/verify-otp`,
          memberOpts(jar, 'POST', { email: expiredOtpEmail, code: '000000' }),
        )
        assert.equal(badVerify.status, 400)
      }
      const maxAttemptsRes = await fetch(
        `${baseUrl}/auth/registration/verify-otp`,
        memberOpts(jar, 'POST', { email: expiredOtpEmail, code: '000000' }),
      )
      assert.equal(maxAttemptsRes.status, 429)

      // Simulate expired challenge directly and verify rejection
      await prisma.emailVerificationChallenge.updateMany({
        where: { email: expiredOtpEmail },
        data: { expiresAt: new Date(Date.now() - 60_000), attempts: 0 },
      })
      const expiredVerify = await fetch(
        `${baseUrl}/auth/registration/verify-otp`,
        memberOpts(jar, 'POST', {
          email: expiredOtpEmail,
          code: capturedOtps.get(expiredOtpEmail),
        }),
      )
      assert.equal(expiredVerify.status, 400)

      // 5. Approved Student Registration + role tampering rejection
      const studentOtpReq = await fetch(
        `${baseUrl}/auth/registration/request-otp`,
        memberOpts(jar, 'POST', { email: studentEmail.toUpperCase() }),
      )
      assert.equal(studentOtpReq.status, 200)
      const studentCode = capturedOtps.get(studentEmail)
      assert.match(studentCode, /^\d{6}$/)

      const studentVerify = await fetch(
        `${baseUrl}/auth/registration/verify-otp`,
        memberOpts(jar, 'POST', { email: studentEmail, code: studentCode }),
      )
      assert.equal(studentVerify.status, 200)
      const studentVerifyBody = await studentVerify.json()
      assert.equal(studentVerifyBody.assignedRole, 'STUDENT')
      assert.ok(studentVerifyBody.verificationToken)

      // Attempt client-supplied role tampering (.strict() rejects extra `role` field)
      const tamperedReg = await fetch(
        `${baseUrl}/auth/register`,
        memberOpts(jar, 'POST', {
          email: studentEmail,
          name: 'Tamper Student',
          password,
          role: 'ADMIN',
          verificationToken: studentVerifyBody.verificationToken,
        }),
      )
      assert.equal(tamperedReg.status, 400)

      const studentJar = { csrfToken: jar.csrfToken }
      const studentReg = await fetch(
        `${baseUrl}/auth/register`,
        memberOpts(studentJar, 'POST', {
          email: studentEmail,
          name: 'Approved Student',
          password,
          department: 'CSE',
          verificationToken: studentVerifyBody.verificationToken,
        }),
      )
      mergeCookies(studentJar, studentReg)
      assert.equal(studentReg.status, 201)
      const studentRegBody = await studentReg.json()
      assert.equal(studentRegBody.user.role, 'STUDENT')
      assert.equal(studentRegBody.user.alumniVerified, false)
      assert.equal(studentRegBody.user.accountStatus, 'ACTIVE')

      // Duplicate registration rejected + reused token rejected
      const dupOtp = await fetch(
        `${baseUrl}/auth/registration/request-otp`,
        memberOpts(jar, 'POST', { email: studentEmail }),
      )
      assert.equal(dupOtp.status, 409)

      const dupTokenReg = await fetch(
        `${baseUrl}/auth/register`,
        memberOpts(jar, 'POST', {
          email: studentEmail,
          name: 'Duplicate Student',
          password,
          verificationToken: studentVerifyBody.verificationToken,
        }),
      )
      assert.equal(dupTokenReg.status, 403)

      // 6. Approved Alumni Registration + automatic authorization + immediate post creation
      const alumniOtpReq = await fetch(
        `${baseUrl}/auth/registration/request-otp`,
        memberOpts(jar, 'POST', { email: alumniEmail }),
      )
      assert.equal(alumniOtpReq.status, 200)

      const alumniVerify = await fetch(
        `${baseUrl}/auth/registration/verify-otp`,
        memberOpts(jar, 'POST', { email: alumniEmail, code: capturedOtps.get(alumniEmail) }),
      )
      assert.equal(alumniVerify.status, 200)
      const alumniVerifyBody = await alumniVerify.json()
      assert.equal(alumniVerifyBody.assignedRole, 'ALUMNI')

      const alumniJar = { csrfToken: jar.csrfToken }
      const alumniReg = await fetch(
        `${baseUrl}/auth/register`,
        memberOpts(alumniJar, 'POST', {
          email: alumniEmail,
          name: 'Approved Alumni',
          password,
          department: 'ECE',
          graduationYear: 2021,
          headline: 'Cloud Engineer',
          verificationToken: alumniVerifyBody.verificationToken,
        }),
      )
      mergeCookies(alumniJar, alumniReg)
      assert.equal(alumniReg.status, 201)
      const alumniRegBody = await alumniReg.json()
      assert.equal(alumniRegBody.user.role, 'ALUMNI')
      assert.equal(alumniRegBody.user.alumniVerified, true)
      assert.equal(alumniRegBody.user.canPublish, true)

      // Alumni can publish posts immediately without manual staff approval
      const createPost = await fetch(
        `${baseUrl}/posts`,
        memberOpts(alumniJar, 'POST', {
          title: 'Phase 2C Auto-Authorized Alumni Post',
          body: 'Sharing career advice from an allowlist-verified alumni account.',
          category: 'NORMAL',
        }),
      )
      assert.equal(createPost.status, 201)

      // 7. Concurrent registration attempts with the same verification token
      await requestRegistrationOtp({ email: concurrentEmail })
      const { verificationToken: sharedToken } = await verifyRegistrationOtp({
        email: concurrentEmail,
        code: capturedOtps.get(concurrentEmail),
      })

      const payload = {
        email: concurrentEmail,
        name: 'Concurrent Student',
        password,
        verificationToken: sharedToken,
      }
      const [concResA, concResB] = await Promise.all([
        fetch(`${baseUrl}/auth/register`, memberOpts({ csrfToken: jar.csrfToken }, 'POST', payload)),
        fetch(`${baseUrl}/auth/register`, memberOpts({ csrfToken: jar.csrfToken }, 'POST', payload)),
      ])
      const statuses = [concResA.status, concResB.status].sort((a, b) => a - b)
      assert.equal(statuses[0], 201)
      assert.ok(statuses[1] === 403 || statuses[1] === 409)

      const countConcurrentUsers = await prisma.user.count({ where: { email: concurrentEmail } })
      assert.equal(countConcurrentUsers, 1)
    })
  } finally {
    const testUsers = await prisma.user.findMany({
      where: { email: { in: createdEmails } },
      select: { id: true },
    })
    const testUserIds = testUsers.map((u) => u.id)
    const allowlistIds = allowlistRows.map((a) => a.id)

    await prisma.post.deleteMany({ where: { authorId: { in: testUserIds } } })
    await prisma.emailVerificationChallenge.deleteMany({ where: { email: { in: createdEmails } } })
    await prisma.authorizedEmail.deleteMany({ where: { id: { in: allowlistIds } } })
    await prisma.authSession.deleteMany({ where: { userId: { in: testUserIds } } })
    await prisma.user.deleteMany({ where: { id: { in: testUserIds } } })
  }
})
