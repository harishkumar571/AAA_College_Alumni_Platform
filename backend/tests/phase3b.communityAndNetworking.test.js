import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { createApp } from '../src/app.js'
import cloudinary from '../src/config/cloudinary.js'
import { prisma } from '../src/config/database.js'
import { hashPassword } from '../src/utils/password.js'

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
  'base64',
)

const TINY_PNG_2 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8BQzwAEjFAMAA7ZAgP/4n9fAAAAAElFTkSuQmCC',
  'base64',
)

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

async function uploadAvatarFile(baseUrl, jar, buffer, filename, mimeType) {
  const form = new FormData()
  form.append('avatar', new Blob([buffer], { type: mimeType }), filename)
  const cookieStr = Object.entries(jar).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ')
  return fetch(`${baseUrl}/profiles/me/avatar`, {
    method: 'POST',
    headers: {
      Origin: 'http://localhost:5173',
      Referer: 'http://localhost:5173/',
      Accept: 'application/json',
      cookie: cookieStr,
      'x-csrf-token': jar.csrfToken,
    },
    body: form,
  })
}

test('Phase 3B profile pictures, opportunity feed sync, private messaging security, and legacy compatibility', async () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
  const password = 'Phase3BTest!2026'
  const passwordHash = await hashPassword(password)

  const adminEmail = `p3b-admin-${suffix}@example.edu`
  const alumniEmail = `p3b-alumni-${suffix}@aaacet.ac.in`
  const studentEmail = `p3b-student-${suffix}@aaacet.ac.in`
  const outsiderEmail = `p3b-outsider-${suffix}@aaacet.ac.in`

  const [adminUser, alumniUser, studentUser, outsiderUser] = await Promise.all([
    prisma.user.create({
      data: { name: 'P3B Admin', email: adminEmail, passwordHash, role: 'ADMIN', canPublish: true },
    }),
    prisma.user.create({
      data: {
        name: 'P3B Alumni',
        email: alumniEmail,
        passwordHash,
        role: 'ALUMNI',
        alumniVerified: true,
        canPublish: true,
        department: 'CSE',
      },
    }),
    prisma.user.create({
      data: {
        name: 'P3B Student',
        email: studentEmail,
        passwordHash,
        role: 'STUDENT',
        canPublish: false,
        department: 'CSE',
      },
    }),
    prisma.user.create({
      data: {
        name: 'P3B Outsider Student',
        email: outsiderEmail,
        passwordHash,
        role: 'STUDENT',
        canPublish: false,
      },
    }),
  ])

  const userIds = [adminUser.id, alumniUser.id, studentUser.id, outsiderUser.id]
  const cloudPublicIdsToCleanup = new Set()

  // Seed legacy unlinked EVENT post to verify safe compatibility without fake dates
  const legacyEventPost = await prisma.post.create({
    data: {
      authorId: alumniUser.id,
      category: 'EVENT',
      title: `Legacy Event Post ${suffix}`,
      body: 'Older unstructured event post shared directly on feed.',
    },
  })

  try {
    await withTestServer(async (baseUrl) => {
      // Login admin, alumni, student, outsider
      const adminJar = {}
      mergeCookies(adminJar, await fetch(`${baseUrl}/admin/auth/csrf`, adminOpts(adminJar, 'GET')))
      assert.equal(
        await fetch(`${baseUrl}/admin/auth/login`, adminOpts(adminJar, 'POST', { email: adminEmail, password })).then((r) => { mergeCookies(adminJar, r); return r.status }),
        200,
      )

      const alumniJar = {}
      mergeCookies(alumniJar, await fetch(`${baseUrl}/auth/csrf`, memberOpts(alumniJar, 'GET')))
      assert.equal(
        await fetch(`${baseUrl}/auth/login`, memberOpts(alumniJar, 'POST', { email: alumniEmail, password })).then((r) => { mergeCookies(alumniJar, r); return r.status }),
        200,
      )

      const studentJar = {}
      mergeCookies(studentJar, await fetch(`${baseUrl}/auth/csrf`, memberOpts(studentJar, 'GET')))
      assert.equal(
        await fetch(`${baseUrl}/auth/login`, memberOpts(studentJar, 'POST', { email: studentEmail, password })).then((r) => { mergeCookies(studentJar, r); return r.status }),
        200,
      )

      const outsiderJar = {}
      mergeCookies(outsiderJar, await fetch(`${baseUrl}/auth/csrf`, memberOpts(outsiderJar, 'GET')))
      assert.equal(
        await fetch(`${baseUrl}/auth/login`, memberOpts(outsiderJar, 'POST', { email: outsiderEmail, password })).then((r) => { mergeCookies(outsiderJar, r); return r.status }),
        200,
      )

      // --- 1. PROFILE PICTURES (upload, replace, remove, display across APIs) ---
      assert.equal((await uploadAvatarFile(baseUrl, {}, TINY_PNG, 'a.png', 'image/png')).status, 401)
      assert.equal((await uploadAvatarFile(baseUrl, alumniJar, Buffer.from('GIF89a'), 'a.gif', 'image/gif')).status, 415)
      assert.equal((await uploadAvatarFile(baseUrl, alumniJar, Buffer.concat([TINY_PNG, Buffer.alloc(5 * 1024 * 1024 + 512)]), 'big.png', 'image/png')).status, 413)

      const firstAvatarRes = await uploadAvatarFile(baseUrl, alumniJar, TINY_PNG, 'avatar1.png', 'image/png')
      assert.equal(firstAvatarRes.status, 200)
      const firstAvatarBody = (await firstAvatarRes.json()).data
      assert.ok(firstAvatarBody.profileImageUrl.startsWith('https://'))

      const firstUserRow = await prisma.user.findUnique({ where: { id: alumniUser.id }, select: { profileImagePublicId: true } })
      const firstPublicId = firstUserRow.profileImagePublicId
      assert.ok(firstPublicId)
      cloudPublicIdsToCleanup.add(firstPublicId)

      // Replace avatar -> cleans up first Cloudinary asset safely
      const secondAvatarRes = await uploadAvatarFile(baseUrl, alumniJar, TINY_PNG_2, 'avatar2.png', 'image/png')
      assert.equal(secondAvatarRes.status, 200)
      const secondAvatarBody = (await secondAvatarRes.json()).data
      assert.notEqual(secondAvatarBody.profileImageUrl, firstAvatarBody.profileImageUrl)

      const secondUserRow = await prisma.user.findUnique({ where: { id: alumniUser.id }, select: { profileImagePublicId: true } })
      const secondPublicId = secondUserRow.profileImagePublicId
      assert.ok(secondPublicId && secondPublicId !== firstPublicId)
      cloudPublicIdsToCleanup.add(secondPublicId)

      await assert.rejects(
        () => cloudinary.api.resource(firstPublicId, { resource_type: 'image', type: 'upload' }),
        (err) => (err?.error?.http_code ?? err?.http_code) === 404,
      )

      // Visible on Admin directory
      const adminUsersRes = await fetch(`${baseUrl}/admin/users?role=ALUMNI&search=${encodeURIComponent(alumniUser.email)}`, adminOpts(adminJar, 'GET'))
      assert.equal(adminUsersRes.status, 200)
      const adminAlumniRow = (await adminUsersRes.json()).data.find((u) => u.id === alumniUser.id)
      assert.equal(adminAlumniRow.profileImageUrl, secondAvatarBody.profileImageUrl)

      // Remove avatar -> nullifies URL & publicId and deletes asset
      const delAvatarRes = await fetch(`${baseUrl}/profiles/me/avatar`, memberOpts(alumniJar, 'DELETE'))
      assert.equal(delAvatarRes.status, 200)
      assert.equal((await delAvatarRes.json()).data.profileImageUrl, null)
      cloudPublicIdsToCleanup.delete(secondPublicId)
      await assert.rejects(
        () => cloudinary.api.resource(secondPublicId, { resource_type: 'image', type: 'upload' }),
        (err) => (err?.error?.http_code ?? err?.http_code) === 404,
      )

      // Student uploads avatar for messaging visibility check
      const studentAvatarRes = await uploadAvatarFile(baseUrl, studentJar, TINY_PNG, 'student.png', 'image/png')
      assert.equal(studentAvatarRes.status, 200)
      const studentAvatarRow = await prisma.user.findUnique({ where: { id: studentUser.id }, select: { profileImagePublicId: true, profileImageUrl: true } })
      cloudPublicIdsToCleanup.add(studentAvatarRow.profileImagePublicId)

      // --- 2. EVENTS, JOBS & INTERNSHIPS SYNC + IDEMPOTENCY + LEGACY COMPAT ---
      const startsAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString()
      const eventMutationId = randomUUID()
      const eventPostPayload = {
        category: 'EVENT',
        body: 'Join alumni speakers in the main auditorium for career talks.',
        clientMutationId: eventMutationId,
        eventDetails: {
          title: `Alumni Summit ${suffix}`,
          location: 'Main Auditorium',
          startsAt,
          registrationUrl: 'https://events.example.edu/summit',
        },
      }

      const eventPostRes = await fetch(`${baseUrl}/posts`, memberOpts(alumniJar, 'POST', eventPostPayload))
      assert.equal(eventPostRes.status, 201)
      const eventPost = (await eventPostRes.json()).data
      assert.ok(eventPost.linkedEvent?.id)

      // Retrying same clientMutationId does not duplicate Event or Post
      const retryEventRes = await fetch(`${baseUrl}/posts`, memberOpts(alumniJar, 'POST', eventPostPayload))
      assert.equal(retryEventRes.status, 200)
      const retryEventPost = (await retryEventRes.json()).data
      assert.equal(retryEventPost.id, eventPost.id)
      assert.equal(await prisma.event.count({ where: { title: `Alumni Summit ${suffix}` } }), 1)

      // Events page shows synced Event AND safe legacy Event post notice
      const publicEventsRes = await fetch(`${baseUrl}/public/events`)
      assert.equal(publicEventsRes.status, 200)
      const publicEventsBody = await publicEventsRes.json()
      assert.ok(publicEventsBody.data.some((e) => e.id === eventPost.linkedEvent.id))
      assert.ok(publicEventsBody.communityNotices.some((p) => p.id === legacyEventPost.id))

      // Student registers for synced Event
      assert.equal(
        (await fetch(`${baseUrl}/events/${eventPost.linkedEvent.id}/registrations`, memberOpts(studentJar, 'POST'))).status,
        201,
      )

      // Alumni publishes JOB and INTERNSHIP posts
      const jobPostRes = await fetch(
        `${baseUrl}/posts`,
        memberOpts(alumniJar, 'POST', {
          category: 'JOB',
          body: 'Hiring backend engineers with Node.js and PostgreSQL skills.',
          jobDetails: {
            title: `Backend Engineer ${suffix}`,
            company: 'AAA Tech Partners',
            location: 'Chennai',
            employmentType: 'Full-time',
            applicationUrl: 'https://jobs.example.edu/backend',
          },
        }),
      )
      assert.equal(jobPostRes.status, 201)
      const jobPost = (await jobPostRes.json()).data
      assert.equal(jobPost.linkedJob.isInternship, false)

      const internPostRes = await fetch(
        `${baseUrl}/posts`,
        memberOpts(alumniJar, 'POST', {
          category: 'INTERNSHIP',
          body: 'Summer software engineering internship for final year students.',
          jobDetails: {
            title: `SWE Intern ${suffix}`,
            company: 'AAA Cloud Labs',
            location: 'Remote',
            duration: '6 months',
            applicationUrl: 'https://jobs.example.edu/intern',
          },
        }),
      )
      assert.equal(internPostRes.status, 201)
      const internPost = (await internPostRes.json()).data
      assert.equal(internPost.linkedJob.isInternship, true)

      const internFilterRes = await fetch(`${baseUrl}/public/jobs?type=internship`)
      const internFilterItems = (await internFilterRes.json()).data
      assert.ok(internFilterItems.some((j) => j.id === internPost.linkedJob.id))
      assert.equal(internFilterItems.some((j) => j.id === jobPost.linkedJob.id), false)

      const jobFilterRes = await fetch(`${baseUrl}/public/jobs?type=job`)
      const jobFilterItems = (await jobFilterRes.json()).data
      assert.ok(jobFilterItems.some((j) => j.id === jobPost.linkedJob.id))
      assert.equal(jobFilterItems.some((j) => j.id === internPost.linkedJob.id), false)

      // Synchronized deletion: deleting job post deletes linked Job record
      assert.equal((await fetch(`${baseUrl}/posts/${jobPost.id}`, memberOpts(alumniJar, 'DELETE'))).status, 204)
      assert.equal(await prisma.job.findUnique({ where: { id: jobPost.linkedJob.id } }), null)

      // --- 3. PRIVATE MESSAGING & PRIVACY CONTROLS ---
      // Before connection acceptance, messaging rejected (403)
      assert.equal((await fetch(`${baseUrl}/network/conversations/${alumniUser.id}`, memberOpts(studentJar, 'GET'))).status, 403)
      assert.equal(
        (await fetch(`${baseUrl}/network/messages`, memberOpts(studentJar, 'POST', { recipientId: alumniUser.id, body: 'Blocked hello' }))).status,
        403,
      )

      // Student connects -> Alumni accepts
      const connRes = await fetch(
        `${baseUrl}/network/connections/${alumniUser.id}`,
        memberOpts(studentJar, 'POST', { message: 'Hello alumni mentor!' }),
      )
      assert.equal(connRes.status, 201)
      const connId = (await connRes.json()).data.id

      assert.equal(
        (await fetch(`${baseUrl}/network/connections/${connId}/respond`, memberOpts(alumniJar, 'PATCH', { status: 'ACCEPTED' }))).status,
        200,
      )

      // Outsider student & Admin cannot read or send into Student/Alumni conversation
      assert.equal((await fetch(`${baseUrl}/network/conversations/${alumniUser.id}`, memberOpts(outsiderJar, 'GET'))).status, 403)
      assert.equal((await fetch(`${baseUrl}/network/conversations/${studentUser.id}`, adminOpts(adminJar, 'GET'))).status, 401)

      // Student messages Alumni -> unread count increments -> Alumni reads -> replies -> Student receives
      assert.equal(
        (await fetch(`${baseUrl}/network/messages`, memberOpts(studentJar, 'POST', { recipientId: alumniUser.id, body: 'Hi! Looking for internship advice.' }))).status,
        201,
      )

      const unreadBeforeRead = (await (await fetch(`${baseUrl}/network/messages/unread-count`, memberOpts(alumniJar, 'GET'))).json()).data.unread
      assert.ok(unreadBeforeRead >= 1)

      const convListRes = await fetch(`${baseUrl}/network/conversations`, memberOpts(alumniJar, 'GET'))
      const convListBody = await convListRes.json()
      const studentConv = convListBody.data.find((c) => c.peer.id === studentUser.id)
      assert.ok(studentConv && studentConv.unread === 1 && studentConv.peer.profileImageUrl === studentAvatarRow.profileImageUrl)

      // Alumni opens thread -> readAt marked -> replies
      const threadRes = await fetch(`${baseUrl}/network/conversations/${studentUser.id}`, memberOpts(alumniJar, 'GET'))
      assert.equal(threadRes.status, 200)
      assert.equal((await threadRes.json()).data.length, 1)

      const unreadAfterRead = (await (await fetch(`${baseUrl}/network/messages/unread-count`, memberOpts(alumniJar, 'GET'))).json()).data.unread
      assert.equal(unreadAfterRead, 0)

      assert.equal(
        (await fetch(`${baseUrl}/network/messages`, memberOpts(alumniJar, 'POST', { recipientId: studentUser.id, body: 'Happy to review your resume!' }))).status,
        201,
      )

      const studentThreadBody = await (await fetch(`${baseUrl}/network/conversations/${alumniUser.id}`, memberOpts(studentJar, 'GET'))).json()
      assert.equal(studentThreadBody.data.length, 2)
      assert.equal(studentThreadBody.data[1].body, 'Happy to review your resume!')

      // Suspended alumni blocked from messaging
      assert.equal(
        (await fetch(`${baseUrl}/admin/members/${alumniUser.id}/deny`, adminOpts(adminJar, 'PATCH', { reason: 'Messaging suspension check' }))).status,
        200,
      )
      assert.equal((await fetch(`${baseUrl}/network/conversations/${studentUser.id}`, memberOpts(alumniJar, 'GET'))).status, 401)
      assert.equal(
        (await fetch(`${baseUrl}/network/messages`, memberOpts(studentJar, 'POST', { recipientId: alumniUser.id, body: 'Should be blocked' }))).status,
        404,
      )
    })
  } finally {
    for (const pid of cloudPublicIdsToCleanup) {
      await cloudinary.uploader.destroy(pid, { resource_type: 'image', type: 'upload' }).catch(() => {})
    }
    await prisma.message.deleteMany({ where: { OR: [{ senderId: { in: userIds } }, { recipientId: { in: userIds } }] } })
    await prisma.connection.deleteMany({ where: { OR: [{ senderId: { in: userIds } }, { recipientId: { in: userIds } }] } })
    await prisma.eventRegistration.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.notification.deleteMany({ where: { OR: [{ recipientId: { in: userIds } }, { actorId: { in: userIds } }] } })
    await prisma.post.deleteMany({ where: { authorId: { in: userIds } } })
    await prisma.event.deleteMany({ where: { creatorId: { in: userIds } } })
    await prisma.job.deleteMany({ where: { creatorId: { in: userIds } } })
    await prisma.authSession.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  }
})
