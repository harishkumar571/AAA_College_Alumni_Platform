import assert from 'node:assert/strict'
import test from 'node:test'
import app from '../src/app.js'
import cloudinary from '../src/config/cloudinary.js'
import { env, isOpenLocalRegistrationEnabled, validateEnv } from '../src/config/env.js'
import { prisma } from '../src/config/database.js'
import { hashPassword } from '../src/utils/password.js'

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
  'base64',
)

const TINY_MP4 = Buffer.from(
  'AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAARmbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAA+gAAQAAAQAAAAAAAAAAAAAAA' +
    'AEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAA5B0cmFrAAAAXHRraGQAAAADAA' +
    'AAAAAAAAAAAAABAAAAAAAAA+gAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAEAAAABAAAAAAAAkZWR0' +
    'cwAAABxlbHN0AAAAAAAAAAEAAAPoAAAEAAABAAAAAAMIbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAyAAAAMgBVxAAAAAAALWhkbHIAAAAAAAAAAHZp' +
    'ZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAACs21pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1' +
    'cmwgAAAAAQAAAnNzdGJsAAAAv3N0c2QAAAAAAAAAAQAAAK9hdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAEAAQABIAAAASAAAAAAAAAABFUxhdmM2' +
    'My4yNC4xMDAgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAANWF2Y0MBZAAK/+EAGGdkAAqs2UQmwEQAAAMABAAAAwDIPEiWWAEABmjr48siwP34+AAA' +
    'AAAQcGFzcAAAAAEAAAABAAAAFGJ0cnQAAAAAAAAhgAAAAAAAAAAYc3R0cwAAAAAAAAABAAAAGQAAAgAAAAAUc3RzcwAAAAAAAAABAAAAAQAAANhj' +
    'dHRzAAAAAAAAABkAAAABAAAEAAAAAAEAAAoAAAAAAQAABAAAAAABAAAAAAAAAAEAAAIAAAAAAQAACgAAAAABAAAEAAAAAAEAAAAAAAAAAQAAAgAAAA' +
    'ABAAAKAAAAAAEAAAQAAAAAAQAAAAAAAAABAAACAAAAAAEAAAoAAAAAAQAABAAAAAABAAAAAAAAAAEAAAIAAAAAAQAACgAAAAABAAAEAAAAAAEAAAAAAA' +
    'AAAQAAAgAAAAABAAAKAAAAAAEAAAQAAAAAAQAAAAAAAAABAAACAAAAABxzdHNjAAAAAAAAAAEAAAABAAAAGQAAAAEAAAB4c3RzegAAAAAAAAAAAAAA' +
    'GQAAAtwAAAAOAAAADAAAAAwAAAAMAAAAFAAAAA4AAAAMAAAADAAAABQAAAAOAAAADAAAAAwAAAAUAAAADgAAAAwAAAAMAAAAFAAAAA4AAAAMAAAA' +
    'DAAAABQAAAAOAAAADAAAAAwAAAAUc3RjbwAAAAAAAAABAAAElgAAAGJ1ZHRhAAAAWm1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAG1kaXJhcHBsAAAAAA' +
    'AAAAAAAAAALWlsc3QAAAAlqXRvbwAAAB1kYXRhAAAAAQAAAABMYXZmNjMuMTYuMTAwAAAACGZyZWUAAAQ4bWRhdAAAAq4GBf//qtxF6b3m2Ui3lizY' +
    'INkj7u94MjY0IC0gY29yZSAxNjUgcjMyMjMgMDQ4MGNiMCAtIEguMjY0L01QRUctNCBBVkMgY29kZWMgLSBDb3B5bGVmdCAyMDAzLTIwMjUgLSBo' +
    'dHRwOi8vd3d3LnZpZGVvbGFuLm9yZy94MjY0Lmh0bWwgLSBvcHRpb25zOiBjYWJhYz0xIHJlZj0zIGRlYmxvY2s9MTowOjAgYW5hbHlzZT0weDM6' +
    'MHgxMTMgbWU9aGV4IHN1Ym1lPTcgcHN5PTEgcHN5X3JkPTEuMDA6MC4wMCBtaXhlZF9yZWY9MSBtZV9yYW5nZT0xNiBjaHJvbWFfbWU9MSB0cmVs' +
    'bGlzPTEgOHg4ZGN0PTEgY3FtPTAgZGVhZHpvbmU9MjEsMTEgZmFzdF9wc2tpcD0xIGNocm9tYV9xcF9vZmZzZXQ9LTIgdGhyZWFkcz0yIGxvb2th' +
    'aGVhZF90aHJlYWRzPTEgc2xpY2VkX3RocmVhZHM9MCBucj0wIGRlY2ltYXRlPTEgaW50ZXJsYWNlZD0wIGJsdXJheV9jb21wYXQ9MCBjb25zdHJh' +
    'aW5lZF9pbnRyYT0wIGJmcmFtZXM9MyBiX3B5cmFtaWQ9MiBiX2FkYXB0PTEgYl9iaWFzPTAgZGlyZWN0PTEgd2VpZ2h0Yj0xIG9wZW5fZ29wPTAg' +
    'd2VpZ2h0cD0yIGtleWludD0yNTAga2V5aW50X21pbj0yNSBzY2VuZWN1dD00MCBpbnRyYV9yZWZyZXNoPTAgcmNfbG9va2FoZWFkPTQwIHJjPWNy' +
    'ZiBtYnRyZWU9MSBjcmY9MjMuMCBxY29tcD0wLjYwIHFwbWluPTAgcXBtYXg9NjkgcXBzdGVwPTQgaXBfcmF0aW89MS40MCBhcT0xOjEuMDAAgAAA' +
    'ACZliIQAO//+46v4FNlvXHQXpyJVO0Y0/PFI9NhQ0tOdQEs6ivQHeQAAAApBmiRsQ7/+qZ00AAAACEGeQniF/wm5AAAACAGeYXRCvww4AAAACAGe' +
    'Y2pCvww5AAAAEEGaaEmoQWiZTAh3//6pnTUAAAAKQZ6GRREsL/8JuQAAAAgBnqV0Qr8MOQAAAAgBnqdqQr8MOAAAABBBmqxJqEFsmUwId//+qZ00A' +
    'AAACkGeykUVLC//CbkAAAAIAZ7pdEK/DDgAAAAIAZ7rakK/DDgAAAAQQZrwSahBbJlMCG///qePiQAAAApBnw5FFSwv/wm5AAAACAGfLXRCvww5AAAA' +
    'ACAGfL2pCvww4AAAAEEGbNEmoQWyZTAhn//6eLfAAAAAKQZ9SRRUsL/8JuQAAAAgBn3F0Qr8MOAAAAAgBn3NqQr8MOAAAABBBm3hJqEFsmUwIV//' +
    '+OI3BAAAACkGflkUVLC//CbgAAAAIAZ+1dEK/DDkAAAAIAZ+3akK/DDk=',
  'base64',
)

async function withDefaultServer(fn) {
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance))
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

function opts(jar, method = 'GET', bodyObj) {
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

async function uploadFormFile(baseUrl, path, fieldName, jar, buffer, fileName, mimeType) {
  const form = new FormData()
  form.append(fieldName, new Blob([buffer], { type: mimeType }), fileName)
  const cookieStr = Object.entries(jar).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ')
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {
      Origin: 'http://localhost:5173',
      ...(jar.csrfToken ? { 'x-csrf-token': jar.csrfToken } : {}),
      ...(cookieStr ? { cookie: cookieStr } : {}),
    },
    body: form,
  })
}

test('Production rejects ALLOW_OPEN_LOCAL_REGISTRATION configuration', () => {
  const bad = validateEnv({
    ...process.env,
    NODE_ENV: 'production',
    ALLOW_OPEN_LOCAL_REGISTRATION: 'true',
  })
  assert.equal(bad.success, false)
  assert.ok(bad.error.issues.some((issue) => issue.path.includes('ALLOW_OPEN_LOCAL_REGISTRATION')))

  const prevEnv = env.NODE_ENV
  try {
    env.NODE_ENV = 'production'
    assert.equal(isOpenLocalRegistrationEnabled(), false)
  } finally {
    env.NODE_ENV = prevEnv
  }
})

test('Phase 3C three-role open dev registration, retired admin routes, student read-only policy, staff publishing, likes/saves, and messaging', async () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
  const password = 'Phase3CPass!2026'
  const passwordHash = await hashPassword(password)
  const studentEmail = `p3c.student-${suffix}@aaacet.ac.in`
  const alumniEmail = `p3c.alumni-${suffix}@aaacet.ac.in`
  const staffEmail = `p3c.staff-${suffix}@aaacet.ac.in`
  const legacyPermStudentEmail = `p3c.legacy.perm-${suffix}@aaacet.ac.in`
  const deniedEmail = `p3c.denied-${suffix}@aaacet.ac.in`
  const deletedEmail = `p3c.deleted-${suffix}@aaacet.ac.in`
  const cloudCleanup = []

  const legacyPermStudent = await prisma.user.create({
    data: {
      name: 'Legacy Permitted Student',
      email: legacyPermStudentEmail,
      passwordHash,
      role: 'STUDENT',
      canPublish: true,
      accountStatus: 'ACTIVE',
    },
  })
  const deniedUser = await prisma.user.create({
    data: {
      name: 'Denied Member',
      email: deniedEmail,
      passwordHash,
      role: 'ALUMNI',
      accountStatus: 'DENIED',
    },
  })
  const deletedUser = await prisma.user.create({
    data: {
      name: 'Deleted Member',
      email: deletedEmail,
      passwordHash,
      role: 'STAFF',
      accountStatus: 'DELETED',
    },
  })

  const emails = [studentEmail, alumniEmail, staffEmail, legacyPermStudentEmail, deniedEmail, deletedEmail]
  const createdPostIds = []
  const createdEventIds = []
  const createdJobIds = []

  try {
    await withDefaultServer(async (baseUrl) => {
      // 1. Admin portal endpoints & origin are disabled in active local configuration
      assert.equal((await fetch(`${baseUrl}/admin/auth/csrf`)).status, 404)
      assert.equal((await fetch(`${baseUrl}/admin/metrics`)).status, 404)
      assert.equal((await fetch(`${baseUrl}/admin/allowlist`)).status, 404)
      const adminOriginRes = await fetch(`${baseUrl}/health`, { headers: { Origin: 'http://localhost:5175' } })
      assert.equal(adminOriginRes.headers.get('access-control-allow-origin'), null)

      const baseJar = {}
      mergeCookies(baseJar, await fetch(`${baseUrl}/auth/csrf`, opts(baseJar, 'GET')))

      // 2. Open registration config reported cleanly
      const cfg = await (await fetch(`${baseUrl}/auth/registration/config`)).json()
      assert.equal(cfg.openRegistration, true)
      assert.equal(cfg.otpRequired, false)
      assert.deepEqual(cfg.allowedRoles, ['STUDENT', 'ALUMNI', 'STAFF'])

      // Public ADMIN registration ALWAYS rejected
      const adminAttempt = await fetch(
        `${baseUrl}/auth/register`,
        opts(baseJar, 'POST', { name: 'Bad Admin', email: `bad-${suffix}@aaacet.ac.in`, role: 'ADMIN', password }),
      )
      assert.equal(adminAttempt.status, 400)

      // Denied and deleted accounts cannot register or log in
      assert.equal(
        (await fetch(`${baseUrl}/auth/register`, opts(baseJar, 'POST', { name: 'Retry Denied', email: deniedEmail, role: 'ALUMNI', password }))).status,
        403,
      )
      assert.equal(
        (await fetch(`${baseUrl}/auth/login`, opts(baseJar, 'POST', { email: deletedEmail, password }))).status,
        403,
      )

      // 3. Direct registration without allowlist or OTP for STUDENT, ALUMNI, and STAFF
      const studentJar = { csrfToken: baseJar.csrfToken }
      const studentRegRes = await fetch(
        `${baseUrl}/auth/register`,
        opts(studentJar, 'POST', {
          name: 'Priya Student',
          email: studentEmail,
          role: 'STUDENT',
          department: 'CSE',
          graduationYear: 2027,
          headline: '3rd Year B.E. CSE',
          password,
        }),
      )
      assert.equal(studentRegRes.status, 201)
      mergeCookies(studentJar, studentRegRes)
      const studentUser = (await studentRegRes.json()).user
      assert.equal(studentUser.role, 'STUDENT')
      assert.equal(studentUser.canPublish, false)
      assert.equal(studentUser.alumniVerified, false)

      const alumniJar = { csrfToken: baseJar.csrfToken }
      const alumniRegRes = await fetch(
        `${baseUrl}/auth/register`,
        opts(alumniJar, 'POST', {
          name: 'Karthik Alumni',
          email: alumniEmail,
          role: 'ALUMNI',
          department: 'ECE',
          graduationYear: 2020,
          company: 'Zoho Corp',
          jobTitle: 'Backend Lead',
          password,
        }),
      )
      assert.equal(alumniRegRes.status, 201)
      mergeCookies(alumniJar, alumniRegRes)
      const alumniUser = (await alumniRegRes.json()).user
      assert.equal(alumniUser.role, 'ALUMNI')
      assert.equal(alumniUser.canPublish, true)
      assert.equal(alumniUser.alumniVerified, false)

      const staffJar = { csrfToken: baseJar.csrfToken }
      const staffRegRes = await fetch(
        `${baseUrl}/auth/register`,
        opts(staffJar, 'POST', {
          name: 'Dr. Meena Staff',
          email: staffEmail,
          role: 'STAFF',
          department: 'IT',
          jobTitle: 'Associate Professor',
          password,
        }),
      )
      assert.equal(staffRegRes.status, 201)
      mergeCookies(staffJar, staffRegRes)
      const staffUser = (await staffRegRes.json()).user
      assert.equal(staffUser.role, 'STAFF')
      assert.equal(staffUser.canPublish, true)
      assert.equal(staffUser.alumniVerified, false)

      // Duplicate email registration rejected
      assert.equal(
        (await fetch(`${baseUrl}/auth/register`, opts(baseJar, 'POST', { name: 'Dup Staff', email: staffEmail, role: 'STAFF', password }))).status,
        409,
      )

      // 4. Student read-only policy enforced on ALL publishing & permission endpoints (even legacy canPublish=true)
      const legacyStuJar = {}
      mergeCookies(legacyStuJar, await fetch(`${baseUrl}/auth/csrf`, opts(legacyStuJar, 'GET')))
      assert.equal(
        (await fetch(`${baseUrl}/auth/login`, opts(legacyStuJar, 'POST', { email: legacyPermStudentEmail, password })).then((r) => { mergeCookies(legacyStuJar, r); return r.status })),
        200,
      )

      for (const sJar of [studentJar, legacyStuJar]) {
        assert.equal((await fetch(`${baseUrl}/posts`, opts(sJar, 'POST', { category: 'NORMAL', body: 'Student post blocked' }))).status, 403)
        assert.equal((await uploadFormFile(baseUrl, '/media/post-media', 'file', sJar, TINY_PNG, 's.png', 'image/png')).status, 403)
        assert.equal((await fetch(`${baseUrl}/events`, opts(sJar, 'POST', { title: 'Student Event', description: 'Blocked student event creation attempt', startsAt: new Date(Date.now() + 86400000).toISOString() }))).status, 403)
        assert.equal((await fetch(`${baseUrl}/jobs`, opts(sJar, 'POST', { title: 'Student Job', company: 'X Corp', description: 'Blocked student job creation attempt' }))).status, 403)
        assert.equal((await fetch(`${baseUrl}/posts/permissions`, opts(sJar, 'POST', { reason: 'Please grant me permission to post updates.' }))).status, 403)
      }

      // Student profile picture upload REMAINS allowed
      const stuAvatarRes = await uploadFormFile(baseUrl, '/profiles/me/avatar', 'avatar', studentJar, TINY_PNG, 'stu.png', 'image/png')
      assert.equal(stuAvatarRes.status, 200)
      const stuRow = await prisma.user.findUnique({ where: { id: studentUser.id }, select: { profileImagePublicId: true } })
      if (stuRow?.profileImagePublicId) cloudCleanup.push({ publicId: stuRow.profileImagePublicId, resourceType: 'image' })

      // 5. Staff & Alumni direct publishing (text, image, Event, Job/Internship) + Edit & Delete own posts
      const staffImgUpload = await uploadFormFile(baseUrl, '/media/post-media', 'file', staffJar, TINY_PNG, 'staff-post.png', 'image/png')
      assert.equal(staffImgUpload.status, 201)
      const staffImgMedia = (await staffImgUpload.json()).data
      if (staffImgMedia?.publicId) cloudCleanup.push({ publicId: staffImgMedia.publicId, resourceType: 'image' })

      const staffPostRes = await fetch(
        `${baseUrl}/posts`,
        opts(staffJar, 'POST', {
          category: 'EVENT',
          title: `Department Symposium ${suffix}`,
          body: 'Faculty and alumni keynote talks in Auditorium A.',
          mediaIds: [staffImgMedia.id],
          eventDetails: {
            title: `Department Symposium ${suffix}`,
            location: 'Auditorium A',
            startsAt: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
          },
        }),
      )
      assert.equal(staffPostRes.status, 201)
      const staffPost = (await staffPostRes.json()).data
      createdPostIds.push(staffPost.id)
      if (staffPost.linkedEvent?.id) createdEventIds.push(staffPost.linkedEvent.id)
      assert.equal(staffPost.author.role, 'STAFF')
      assert.equal(staffPost.author.alumniVerified, false)

      const staffVideoUpload = await uploadFormFile(baseUrl, '/media/post-media', 'file', staffJar, TINY_MP4, 'staff-video.mp4', 'video/mp4')
      assert.equal(staffVideoUpload.status, 201)
      const staffVideoMedia = (await staffVideoUpload.json()).data
      if (staffVideoMedia?.publicId) cloudCleanup.push({ publicId: staffVideoMedia.publicId, resourceType: 'video' })

      const staffVideoPostRes = await fetch(
        `${baseUrl}/posts`,
        opts(staffJar, 'POST', {
          category: 'MEDIA',
          title: `Lab Tour Clip ${suffix}`,
          body: 'Quick walkthrough of the newly upgraded lab.',
          mediaIds: [staffVideoMedia.id],
        }),
      )
      assert.equal(staffVideoPostRes.status, 201)
      const staffVideoPost = (await staffVideoPostRes.json()).data
      createdPostIds.push(staffVideoPost.id)
      assert.equal(staffVideoPost.media[0].type, 'VIDEO')

      // Alumni publishes Job post without requiring alumniVerified=true
      const alumniJobRes = await fetch(
        `${baseUrl}/posts`,
        opts(alumniJar, 'POST', {
          category: 'JOB',
          body: 'Hiring junior full-stack engineers for core web services.',
          jobDetails: {
            title: `Junior Engineer ${suffix}`,
            company: 'Zoho Corp',
            location: 'Chennai',
            employmentType: 'Full-time',
          },
        }),
      )
      assert.equal(alumniJobRes.status, 201)
      const alumniJobPost = (await alumniJobRes.json()).data
      createdPostIds.push(alumniJobPost.id)
      if (alumniJobPost.linkedJob?.id) createdJobIds.push(alumniJobPost.linkedJob.id)
      assert.equal(alumniJobPost.author.role, 'ALUMNI')
      assert.equal(alumniJobPost.author.alumniVerified, false)

      // Staff can edit & delete own post, CANNOT edit/delete Alumni's post
      const staffEditForbidden = await fetch(
        `${baseUrl}/posts/${alumniJobPost.id}`,
        opts(staffJar, 'PATCH', { body: 'Unauthorized staff edit attempt' }),
      )
      assert.equal(staffEditForbidden.status, 403)
      const staffDeleteForbidden = await fetch(`${baseUrl}/posts/${alumniJobPost.id}`, opts(staffJar, 'DELETE'))
      assert.equal(staffDeleteForbidden.status, 403)

      const staffEditOwn = await fetch(
        `${baseUrl}/posts/${staffPost.id}`,
        opts(staffJar, 'PATCH', { body: 'Updated keynote schedule for Auditorium A.' }),
      )
      assert.equal(staffEditOwn.status, 200)
      assert.equal((await staffEditOwn.json()).data.body, 'Updated keynote schedule for Auditorium A.')

      // Both Staff and Alumni listings visible on public Events & Jobs pages + Alumni directory
      const evBody = await (await fetch(`${baseUrl}/public/events`)).json()
      assert.ok(evBody.data.some((e) => e.id === staffPost.linkedEvent.id && e.creator.role === 'STAFF'))
      const jobBody = await (await fetch(`${baseUrl}/public/jobs?type=job`)).json()
      assert.ok(jobBody.data.some((j) => j.id === alumniJobPost.linkedJob.id && j.creator.role === 'ALUMNI'))
      const pubAlumni = await (await fetch(`${baseUrl}/public/alumni?search=${encodeURIComponent('Karthik')}`)).json()
      assert.ok(pubAlumni.data.some((a) => a.id === alumniUser.id && a.role === 'ALUMNI' && a.alumniVerified === false))

      // 6. Student sees Staff & Alumni posts, likes, comments, saves + persistence across logout/login
      const feedRes = await fetch(`${baseUrl}/posts`, opts(studentJar, 'GET'))
      assert.equal(feedRes.status, 200)
      const feedItems = (await feedRes.json()).data
      assert.ok(feedItems.some((p) => p.id === staffPost.id))
      assert.ok(feedItems.some((p) => p.id === alumniJobPost.id))

      assert.equal((await (await fetch(`${baseUrl}/posts/${staffPost.id}/likes`, opts(studentJar, 'POST'))).json()).data.liked, true)
      assert.equal((await (await fetch(`${baseUrl}/posts/${staffPost.id}/save`, opts(studentJar, 'POST'))).json()).data.saved, true)
      const cmtRes = await fetch(`${baseUrl}/posts/${staffPost.id}/comments`, opts(studentJar, 'POST', { body: 'Excited to attend!' }))
      assert.equal(cmtRes.status, 201)
      assert.equal((await cmtRes.json()).data.author.role, 'STUDENT')

      // Logout + Login back as Student verifies Like & Save persisted
      await fetch(`${baseUrl}/auth/logout`, opts(studentJar, 'POST'))
      const freshStuJar = {}
      mergeCookies(freshStuJar, await fetch(`${baseUrl}/auth/csrf`, opts(freshStuJar, 'GET')))
      assert.equal(
        (await fetch(`${baseUrl}/auth/login`, opts(freshStuJar, 'POST', { email: studentEmail, password })).then((r) => { mergeCookies(freshStuJar, r); return r.status })),
        200,
      )
      const refreshedFeed = (await (await fetch(`${baseUrl}/posts`, opts(freshStuJar, 'GET'))).json()).data
      const persistedPost = refreshedFeed.find((p) => p.id === staffPost.id)
      assert.equal(persistedPost.likedByMe, true)
      assert.equal(persistedPost.savedByMe, true)
      const savedList = (await (await fetch(`${baseUrl}/posts/saved`, opts(freshStuJar, 'GET'))).json()).data
      assert.ok(savedList.some((entry) => entry.post.id === staffPost.id))

      // 7. Student <-> Staff messaging requires accepted connection and blocks outsiders
      assert.equal(
        (await fetch(`${baseUrl}/network/messages`, opts(freshStuJar, 'POST', { recipientId: staffUser.id, body: 'Blocked before accept' }))).status,
        403,
      )
      const connReqRes = await fetch(
        `${baseUrl}/network/connections/${staffUser.id}`,
        opts(freshStuJar, 'POST', { message: 'Hello Professor!' }),
      )
      assert.equal(connReqRes.status, 201)
      const connId = (await connReqRes.json()).data.id
      assert.equal(
        (await fetch(`${baseUrl}/network/connections/${connId}/respond`, opts(staffJar, 'PATCH', { status: 'ACCEPTED' }))).status,
        200,
      )
      const msgRes = await fetch(
        `${baseUrl}/network/messages`,
        opts(freshStuJar, 'POST', { recipientId: staffUser.id, body: 'Can I present a project?' }),
      )
      assert.equal(msgRes.status, 201)
      // Outsider Alumni cannot peek at Student<->Staff conversation
      assert.equal((await fetch(`${baseUrl}/network/conversations/${staffUser.id}`, opts(alumniJar, 'GET'))).status, 403)
      // Staff sees student message and Student profile
      const staffConv = (await (await fetch(`${baseUrl}/network/conversations/${studentUser.id}`, opts(staffJar, 'GET'))).json()).data
      assert.equal(staffConv.length, 1)

      // Deleting own post succeeds for Alumni & cleans linked job
      assert.equal((await fetch(`${baseUrl}/posts/${alumniJobPost.id}`, opts(alumniJar, 'DELETE'))).status, 204)
      assert.equal(await prisma.job.findUnique({ where: { id: alumniJobPost.linkedJob.id } }), null)
    })
  } finally {
    const users = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true, profileImagePublicId: true } })
    const userIds = users.map((u) => u.id)
    for (const u of users) {
      if (u.profileImagePublicId) cloudCleanup.push({ publicId: u.profileImagePublicId, resourceType: 'image' })
    }
    if (userIds.length > 0) {
      const userPosts = await prisma.post.findMany({
        where: { authorId: { in: userIds } },
        select: { id: true, linkedEventId: true, linkedJobId: true, media: { select: { publicId: true, type: true } } },
      })
      for (const p of userPosts) {
        for (const m of p.media || []) {
          if (m.publicId) cloudCleanup.push({ publicId: m.publicId, resourceType: m.type === 'VIDEO' ? 'video' : 'image' })
        }
        if (p.linkedEventId) createdEventIds.push(p.linkedEventId)
        if (p.linkedJobId) createdJobIds.push(p.linkedJobId)
      }
      await prisma.message.deleteMany({ where: { OR: [{ senderId: { in: userIds } }, { recipientId: { in: userIds } }] } })
      await prisma.connection.deleteMany({ where: { OR: [{ senderId: { in: userIds } }, { recipientId: { in: userIds } }] } })
      await prisma.notification.deleteMany({ where: { OR: [{ recipientId: { in: userIds } }, { actorId: { in: userIds } }] } })
      await prisma.post.deleteMany({ where: { authorId: { in: userIds } } })
      if (createdEventIds.length) await prisma.event.deleteMany({ where: { id: { in: createdEventIds } } })
      if (createdJobIds.length) await prisma.job.deleteMany({ where: { id: { in: createdJobIds } } })
      await prisma.authSession.deleteMany({ where: { userId: { in: userIds } } })
      await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    }
    for (const asset of cloudCleanup) {
      try {
        await cloudinary.uploader.destroy(asset.publicId, { resource_type: asset.resourceType, invalidate: true })
      } catch {}
    }
  }
})
