import assert from 'node:assert/strict'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { env, isDevOtpBypassEnabled, validateEnv } from '../src/config/env.js'
import { prisma } from '../src/config/database.js'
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

function opts(origin, csrfKey, jar, method = 'GET', bodyObj) {
  const cookieStr = Object.entries(jar).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ')
  const headers = {
    Origin: origin,
    Referer: `${origin}/`,
    Accept: 'application/json',
    ...(cookieStr ? { cookie: cookieStr } : {}),
  }
  if (method !== 'GET' && jar[csrfKey]) headers['x-csrf-token'] = jar[csrfKey]
  if (bodyObj !== undefined) headers['content-type'] = 'application/json'
  return { method, headers, ...(bodyObj !== undefined ? { body: JSON.stringify(bodyObj) } : {}) }
}

const memberOpts = (jar, method = 'GET', body) => opts('http://localhost:5173', 'csrfToken', jar, method, body)
const adminOpts = (jar, method = 'GET', body) => opts('http://localhost:5175', 'adminCsrfToken', jar, method, body)

test('Production rejects ALLOW_DEV_REGISTRATION_WITHOUT_OTP configuration', () => {
  const badProd = validateEnv({
    ...process.env,
    NODE_ENV: 'production',
    ALLOW_DEV_REGISTRATION_WITHOUT_OTP: 'true',
  })
  assert.equal(badProd.success, false)
  assert.ok(badProd.error.issues.some((i) => i.path.includes('ALLOW_DEV_REGISTRATION_WITHOUT_OTP')))

  const validProd = validateEnv({
    ...process.env,
    NODE_ENV: 'production',
    ALLOW_DEV_REGISTRATION_WITHOUT_OTP: 'false',
  })
  assert.equal(validProd.success, true)
})

test('Phase 2C refinement: dev OTP bypass registration, direct alumni posting, legacy authorization, and student feed interaction', async (t) => {
  const prevBypass = env.ALLOW_DEV_REGISTRATION_WITHOUT_OTP
  const prevNodeEnv = env.NODE_ENV
  env.NODE_ENV = 'development'
  env.ALLOW_DEV_REGISTRATION_WITHOUT_OTP = true
  t.after(() => {
    env.NODE_ENV = prevNodeEnv
    env.ALLOW_DEV_REGISTRATION_WITHOUT_OTP = prevBypass
  })

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
  const password = 'RefinementPass!2026'
  const passwordHash = await hashPassword(password)

  const adminEmail = `p2cr-admin-${suffix}@example.edu`
  const studentEmail = `p2cr-student-${suffix}@aaacet.ac.in`
  const alumniEmail = `p2cr-alumni-${suffix}@aaacet.ac.in`
  const revokedEmail = `p2cr-revoked-${suffix}@aaacet.ac.in`
  const deletedEmail = `p2cr-deleted-${suffix}@aaacet.ac.in`
  const legacyPendingEmail = `p2cr-legacy-target-${suffix}@example.edu`
  const legacyUntouchedEmail = `p2cr-legacy-untouched-${suffix}@example.edu`

  const adminUser = await prisma.user.create({
    data: { name: 'Phase2CR Admin', email: adminEmail, passwordHash, role: 'ADMIN', canPublish: true },
  })
  const deletedUser = await prisma.user.create({
    data: {
      name: 'Soft Deleted Member',
      email: deletedEmail,
      passwordHash,
      role: 'ALUMNI',
      accountStatus: 'DELETED',
      deletedAt: new Date(),
      deletedReason: 'Archived before test',
      deletedById: adminUser.id,
    },
  })
  const legacyTargetUser = await prisma.user.create({
    data: {
      name: 'Legacy Alumni Target',
      email: legacyPendingEmail,
      passwordHash,
      role: 'ALUMNI',
      alumniVerified: false,
      canPublish: false,
    },
  })
  const legacyUntouchedUser = await prisma.user.create({
    data: {
      name: 'Legacy Alumni Untouched',
      email: legacyUntouchedEmail,
      passwordHash,
      role: 'ALUMNI',
      alumniVerified: false,
      canPublish: false,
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
  ])

  const allEmails = [
    adminEmail,
    studentEmail,
    alumniEmail,
    revokedEmail,
    deletedEmail,
    legacyPendingEmail,
    legacyUntouchedEmail,
  ]

  try {
    await withTestServer(async (baseUrl) => {
      const jar = {}
      mergeCookies(jar, await fetch(`${baseUrl}/auth/csrf`, memberOpts(jar, 'GET')))

      // 1. Config endpoint confirms dev bypass active in development, never in production
      const cfgRes = await fetch(`${baseUrl}/auth/registration/config`)
      assert.equal(cfgRes.status, 200)
      const cfg = await cfgRes.json()
      assert.equal(cfg.otpRequired, false)
      assert.equal(cfg.mode, 'development_bypass')

      // Production runtime safety check rejects bypass
      env.NODE_ENV = 'production'
      assert.equal(isDevOtpBypassEnabled(), false)
      const prodAttempt = await fetch(
        `${baseUrl}/auth/register`,
        memberOpts(jar, 'POST', { email: studentEmail, name: 'Prod Bypass', password }),
      )
      assert.equal(prodAttempt.status, 503)
      env.NODE_ENV = 'development'

      // 2. Unauthorized, revoked, deleted rejected on check-eligibility & register
      const unlistedCheck = await fetch(
        `${baseUrl}/auth/registration/check-eligibility`,
        memberOpts(jar, 'POST', { email: `unlisted-${suffix}@example.com` }),
      )
      assert.equal(unlistedCheck.status, 403)

      const unlistedReg = await fetch(
        `${baseUrl}/auth/register`,
        memberOpts(jar, 'POST', { email: `unlisted-${suffix}@example.com`, name: 'Unlisted User', password }),
      )
      assert.equal(unlistedReg.status, 403)

      const revokedCheck = await fetch(
        `${baseUrl}/auth/registration/check-eligibility`,
        memberOpts(jar, 'POST', { email: revokedEmail }),
      )
      assert.equal(revokedCheck.status, 403)

      const deletedCheck = await fetch(
        `${baseUrl}/auth/registration/check-eligibility`,
        memberOpts(jar, 'POST', { email: deletedEmail }),
      )
      assert.equal(deletedCheck.status, 403)

      // 3. Approved student registration without OTP (zero challenges created, role enforced)
      const studentCheck = await fetch(
        `${baseUrl}/auth/registration/check-eligibility`,
        memberOpts(jar, 'POST', { email: studentEmail }),
      )
      assert.equal(studentCheck.status, 200)
      const studentCheckBody = await studentCheck.json()
      assert.equal(studentCheckBody.eligible, true)
      assert.equal(studentCheckBody.otpRequired, false)
      assert.equal(studentCheckBody.assignedRole, 'STUDENT')

      const tamperStudent = await fetch(
        `${baseUrl}/auth/register`,
        memberOpts(jar, 'POST', { email: studentEmail, name: 'Tamper Role', password, role: 'ADMIN' }),
      )
      assert.equal(tamperStudent.status, 400)

      const studentJar = { csrfToken: jar.csrfToken }
      const studentReg = await fetch(
        `${baseUrl}/auth/register`,
        memberOpts(studentJar, 'POST', {
          email: studentEmail,
          name: 'Refinement Student',
          password,
          department: 'CSE',
        }),
      )
      mergeCookies(studentJar, studentReg)
      assert.equal(studentReg.status, 201)
      const studentUser = (await studentReg.json()).user
      assert.equal(studentUser.role, 'STUDENT')
      assert.equal(studentUser.canPublish, false)

      // Student publishing permission policy preserved (read-only students)
      const studentPostAttempt = await fetch(
        `${baseUrl}/posts`,
        memberOpts(studentJar, 'POST', { body: 'Unauthorized student post test', category: 'NORMAL' }),
      )
      assert.equal(studentPostAttempt.status, 403)

      // 4. Approved alumni registration without OTP + direct posting (including category & link)
      const alumniJar = { csrfToken: jar.csrfToken }
      const alumniReg = await fetch(
        `${baseUrl}/auth/register`,
        memberOpts(alumniJar, 'POST', {
          email: alumniEmail,
          name: 'Refinement Alumni',
          password,
          department: 'ECE',
          graduationYear: 2020,
          headline: 'Principal Engineer',
        }),
      )
      mergeCookies(alumniJar, alumniReg)
      assert.equal(alumniReg.status, 201)
      const alumniUser = (await alumniReg.json()).user
      assert.equal(alumniUser.role, 'ALUMNI')
      assert.equal(alumniUser.alumniVerified, true)
      assert.equal(alumniUser.canPublish, true)

      const otpCount = await prisma.emailVerificationChallenge.count({
        where: { email: { in: [studentEmail, alumniEmail] } },
      })
      assert.equal(otpCount, 0)

      const alumniPostRes = await fetch(
        `${baseUrl}/posts`,
        memberOpts(alumniJar, 'POST', {
          title: 'Campus Referral Links',
          body: 'Apply via https://example.edu/careers for new grad roles.',
          category: 'JOB',
          jobDetails: {
            title: 'Graduate Software Engineer',
            company: 'Example Tech',
            applicationUrl: 'https://example.edu/careers',
          },
        }),
      )
      assert.equal(alumniPostRes.status, 201)
      const alumniPost = (await alumniPostRes.json()).data
      assert.equal(alumniPost.author.role, 'ALUMNI')
      assert.equal(alumniPost.category, 'JOB')

      // 5. Legacy alumni can publish without waiting for staff approval; admin verification remains an optional identity badge
      const legacyJar = {}
      mergeCookies(legacyJar, await fetch(`${baseUrl}/auth/csrf`, memberOpts(legacyJar, 'GET')))
      const legacyLogin = await fetch(
        `${baseUrl}/auth/login`,
        memberOpts(legacyJar, 'POST', { email: legacyPendingEmail, password }),
      )
      mergeCookies(legacyJar, legacyLogin)
      assert.equal(legacyLogin.status, 200)

      // Admin portal login + explicit verification flag toggle on ONLY legacyTargetUser
      const adminJar = {}
      mergeCookies(adminJar, await fetch(`${baseUrl}/admin/auth/csrf`, adminOpts(adminJar, 'GET')))
      const adminLogin = await fetch(
        `${baseUrl}/admin/auth/login`,
        adminOpts(adminJar, 'POST', { email: adminEmail, password }),
      )
      mergeCookies(adminJar, adminLogin)
      assert.equal(adminLogin.status, 200)

      // Ordinary student cannot toggle admin verification flags
      const studentAuthAttempt = await fetch(
        `${baseUrl}/admin/alumni/${legacyTargetUser.id}/verification`,
        memberOpts(studentJar, 'PATCH', { verified: true }),
      )
      assert.equal(studentAuthAttempt.status, 403)

      const authLegacyRes = await fetch(
        `${baseUrl}/admin/alumni/${legacyTargetUser.id}/verification`,
        adminOpts(adminJar, 'PATCH', { verified: true }),
      )
      assert.equal(authLegacyRes.status, 200)
      const authLegacyBody = await authLegacyRes.json()
      assert.equal(authLegacyBody.data.alumniVerified, true)
      assert.equal(authLegacyBody.data.canPublish, true)

      // Other untouched legacy account remains unverified identity
      const stillPending = await prisma.user.findUnique({
        where: { id: legacyUntouchedUser.id },
        select: { alumniVerified: true, canPublish: true },
      })
      assert.equal(stillPending.alumniVerified, false)
      assert.equal(stillPending.canPublish, false)

      // Legacy alumni publishes directly
      const legacyPublishedRes = await fetch(
        `${baseUrl}/posts`,
        memberOpts(legacyJar, 'POST', { body: 'Authorized legacy alumni post!', category: 'NORMAL' }),
      )
      assert.equal(legacyPublishedRes.status, 201)
      const legacyPost = (await legacyPublishedRes.json()).data

      // 6. Unauthorized feed rejected; student sees alumni posts, likes, comments, persists across logout/login
      const unauthFeed = await fetch(`${baseUrl}/posts`)
      assert.equal(unauthFeed.status, 401)

      const feedRes = await fetch(`${baseUrl}/posts`, memberOpts(studentJar, 'GET'))
      assert.equal(feedRes.status, 200)
      const feedPosts = (await feedRes.json()).data
      const seenAllowlistPost = feedPosts.find((p) => p.id === alumniPost.id)
      const seenLegacyPost = feedPosts.find((p) => p.id === legacyPost.id)
      assert.ok(seenAllowlistPost)
      assert.ok(seenLegacyPost)
      assert.equal(seenAllowlistPost.author.name, 'Refinement Alumni')
      assert.equal(seenAllowlistPost.author.role, 'ALUMNI')

      const likeRes = await fetch(`${baseUrl}/posts/${alumniPost.id}/likes`, memberOpts(studentJar, 'POST'))
      assert.equal(likeRes.status, 200)
      assert.equal((await likeRes.json()).data.liked, true)

      const commentRes = await fetch(
        `${baseUrl}/posts/${alumniPost.id}/comments`,
        memberOpts(studentJar, 'POST', { body: 'Thank you for sharing this alumni opportunity!' }),
      )
      assert.equal(commentRes.status, 201)

      // Logout and log back in -> verify persistence of post, like count, and comment count
      await fetch(`${baseUrl}/auth/logout`, memberOpts(studentJar, 'POST'))
      const studentReloginJar = {}
      mergeCookies(studentReloginJar, await fetch(`${baseUrl}/auth/csrf`, memberOpts(studentReloginJar, 'GET')))
      const reloginRes = await fetch(
        `${baseUrl}/auth/login`,
        memberOpts(studentReloginJar, 'POST', { email: studentEmail, password }),
      )
      mergeCookies(studentReloginJar, reloginRes)
      assert.equal(reloginRes.status, 200)

      const persistedFeedRes = await fetch(`${baseUrl}/posts?category=JOB`, memberOpts(studentReloginJar, 'GET'))
      assert.equal(persistedFeedRes.status, 200)
      const persistedPost = (await persistedFeedRes.json()).data.find((p) => p.id === alumniPost.id)
      assert.ok(persistedPost)
      assert.equal(persistedPost.likedByMe, true)
      assert.equal(persistedPost._count.likes, 1)
      assert.equal(persistedPost._count.comments, 1)

      // 7. Denied alumni cannot publish; denied student cannot access feed or interact
      const denyAlumniRes = await fetch(
        `${baseUrl}/admin/members/${alumniUser.id}/deny`,
        adminOpts(adminJar, 'PATCH', { reason: 'Suspension blocks alumni publishing' }),
      )
      assert.equal(denyAlumniRes.status, 200)
      const deniedAlumniPost = await fetch(
        `${baseUrl}/posts`,
        memberOpts(alumniJar, 'POST', { body: 'Blocked post from suspended alumni', category: 'NORMAL' }),
      )
      assert.equal(deniedAlumniPost.status, 401)

      const denyStudentRes = await fetch(
        `${baseUrl}/admin/members/${studentUser.id}/deny`,
        adminOpts(adminJar, 'PATCH', { reason: 'Suspension blocks student feed interaction' }),
      )
      assert.equal(denyStudentRes.status, 200)
      const deniedFeed = await fetch(`${baseUrl}/posts`, memberOpts(studentReloginJar, 'GET'))
      assert.equal(deniedFeed.status, 401)
      const deniedComment = await fetch(
        `${baseUrl}/posts/${alumniPost.id}/comments`,
        memberOpts(studentReloginJar, 'POST', { body: 'Blocked comment' }),
      )
      assert.equal(deniedComment.status, 401)
    })
  } finally {
    const users = await prisma.user.findMany({ where: { email: { in: allEmails } }, select: { id: true } })
    const userIds = users.map((u) => u.id)
    const allowIds = allowlistRows.map((a) => a.id)

    await prisma.notification.deleteMany({ where: { OR: [{ recipientId: { in: userIds } }, { actorId: { in: userIds } }] } })
    await prisma.comment.deleteMany({ where: { authorId: { in: userIds } } })
    await prisma.like.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.post.deleteMany({ where: { authorId: { in: userIds } } })
    await prisma.emailVerificationChallenge.deleteMany({ where: { email: { in: allEmails } } })
    await prisma.authorizedEmail.deleteMany({ where: { id: { in: allowIds } } })
    await prisma.authSession.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  }
})
