import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { prisma } from '../src/config/database.js'
import { rankMembersByQuery } from '../src/utils/fuzzySearch.js'
import { hashPassword } from '../src/utils/password.js'

async function withTestServer(fn) {
  const testApp = createApp({ enableAdminPortal: false, openRegistration: true, registrationMode: 'direct' })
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

function reqOpts(jar, method = 'GET', bodyObj) {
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

async function loginMember(baseUrl, email, password) {
  const jar = {}
  const csrfRes = await fetch(`${baseUrl}/auth/csrf`, reqOpts(jar, 'GET'))
  mergeCookies(jar, csrfRes)
  const res = await fetch(`${baseUrl}/auth/login`, reqOpts(jar, 'POST', { email, password }))
  assert.equal(res.status, 200)
  mergeCookies(jar, res)
  return jar
}

test('rankMembersByQuery supports partial names, typos, case-insensitivity, and exact match priority', () => {
  const sampleMembers = [
    { id: '1', name: 'Harish Kumar', department: 'CSE', graduationYear: 2024, company: 'Zoho', role: 'ALUMNI' },
    { id: '2', name: 'Harishankar Babu', department: 'ECE', graduationYear: 2025, role: 'STUDENT' },
    { id: '3', name: 'Dr. Kavitha Raman', department: 'IT', role: 'STAFF' },
    { id: '4', name: 'Priyadharshini S', department: 'AIDS', graduationYear: 2023, role: 'ALUMNI' },
  ]

  const exactFirst = rankMembersByQuery(sampleMembers, 'harish kumar')
  assert.equal(exactFirst[0].id, '1')

  const typoMatch = rankMembersByQuery(sampleMembers, 'Harsih Kumr')
  assert.equal(typoMatch[0].id, '1')

  const partialMatch = rankMembersByQuery(sampleMembers, 'kavith')
  assert.equal(partialMatch[0].id, '3')

  const deptMatch = rankMembersByQuery(sampleMembers, 'aids')
  assert.equal(deptMatch[0].id, '4')
})

test('Live smart member search (Students, Alumni, Staff) and LinkedIn-style 6 reactions API', async (t) => {
  const tag = `${Date.now()}-${randomUUID().slice(0, 6)}`
  const studentEmail = `smart-student-${tag}@aaacet.ac.in`
  const alumniEmail = `smart-alumni-${tag}@aaacet.ac.in`
  const staffEmail = `smart-staff-${tag}@aaacet.ac.in`
  const password = 'TestPassword@2026'
  const passwordHash = await hashPassword(password)

  const createdUserIds = []
  const createdPostIds = []

  t.after(async () => {
    if (createdPostIds.length) {
      await prisma.post.deleteMany({ where: { id: { in: createdPostIds } } })
    }
    if (createdUserIds.length) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } })
    }
  })

  const [student, alumni, staff] = await Promise.all([
    prisma.user.create({
      data: {
        email: studentEmail,
        passwordHash,
        name: `Aarav Krishnan ${tag}`,
        role: 'STUDENT',
        accountStatus: 'ACTIVE',
        department: 'CSE',
        graduationYear: 2027,
      },
    }),
    prisma.user.create({
      data: {
        email: alumniEmail,
        passwordHash,
        name: `Meenakshi Sundaram ${tag}`,
        role: 'ALUMNI',
        accountStatus: 'ACTIVE',
        alumniVerified: true,
        department: 'ECE',
        graduationYear: 2021,
        company: 'Freshworks',
      },
    }),
    prisma.user.create({
      data: {
        email: staffEmail,
        passwordHash,
        name: `Prof. Rajeshwari Devi ${tag}`,
        role: 'STAFF',
        accountStatus: 'ACTIVE',
        department: 'IT',
      },
    }),
  ])
  createdUserIds.push(student.id, alumni.id, staff.id)

  const post = await prisma.post.create({
    data: {
      authorId: alumni.id,
      category: 'NORMAL',
      title: `Reactions Test Post ${tag}`,
      body: 'Testing LinkedIn-style 6 reactions persistence and counts.',
    },
  })
  createdPostIds.push(post.id)

  // Seed a legacy-like default LIKE from staff directly (without specifying type)
  await prisma.like.create({
    data: {
      postId: post.id,
      userId: staff.id,
    },
  })

  await withTestServer(async (baseUrl) => {
    const studentJar = await loginMember(baseUrl, studentEmail, password)
    const alumniJar = await loginMember(baseUrl, alumniEmail, password)

    // 1. Smart member fuzzy search across Students, Alumni, Staff
    const typoQueryRes = await fetch(
      `${baseUrl}/network/members?search=${encodeURIComponent(`Meenaskhi ${tag}`)}&limit=8`,
      reqOpts(studentJar, 'GET'),
    )
    assert.equal(typoQueryRes.status, 200)
    const typoBody = await typoQueryRes.json()
    assert.equal(typoBody.data.some((m) => m.id === alumni.id), true)

    const staffPartialRes = await fetch(
      `${baseUrl}/network/members?search=${encodeURIComponent(`Rajeshwri`)}&limit=20`,
      reqOpts(studentJar, 'GET'),
    )
    assert.equal(staffPartialRes.status, 200)
    const staffPartialBody = await staffPartialRes.json()
    assert.equal(staffPartialBody.data.some((m) => m.id === staff.id && m.role === 'STAFF'), true)

    // 2. Invalid reaction rejected with 400
    await fetch(`${baseUrl}/auth/csrf`, reqOpts(studentJar, 'GET')).then((r) => mergeCookies(studentJar, r))
    const invalidRes = await fetch(
      `${baseUrl}/posts/${post.id}/likes`,
      reqOpts(studentJar, 'POST', { type: 'ANGRY' }),
    )
    assert.equal(invalidRes.status, 400)

    // 3. Student reacts with CELEBRATE alongside staff's existing default LIKE
    const celebrateRes = await fetch(
      `${baseUrl}/posts/${post.id}/likes`,
      reqOpts(studentJar, 'POST', { type: 'CELEBRATE' }),
    )
    assert.equal(celebrateRes.status, 200)
    const celebrateJson = await celebrateRes.json()
    assert.equal(celebrateJson.data.liked, true)
    assert.equal(celebrateJson.data.reaction, 'CELEBRATE')
    assert.equal(celebrateJson.data.totalReactions, 2)
    assert.equal(celebrateJson.data.reactionSummary.LIKE, 1)
    assert.equal(celebrateJson.data.reactionSummary.CELEBRATE, 1)

    // 4. Student switches to INSIGHTFUL (must update in place, still 2 total rows)
    const switchRes = await fetch(
      `${baseUrl}/posts/${post.id}/likes`,
      reqOpts(studentJar, 'POST', { type: 'INSIGHTFUL' }),
    )
    assert.equal(switchRes.status, 200)
    const switchJson = await switchRes.json()
    assert.equal(switchJson.data.reaction, 'INSIGHTFUL')
    assert.equal(switchJson.data.totalReactions, 2)
    assert.equal(switchJson.data.reactionSummary.CELEBRATE, 0)
    assert.equal(switchJson.data.reactionSummary.INSIGHTFUL, 1)

    // Verify all 6 reaction enum values work cleanly
    for (const type of ['SUPPORT', 'LOVE', 'FUNNY']) {
      const r = await fetch(`${baseUrl}/posts/${post.id}/likes`, reqOpts(studentJar, 'POST', { type }))
      assert.equal(r.status, 200)
      const j = await r.json()
      assert.equal(j.data.reaction, type)
      assert.equal(j.data.totalReactions, 2)
    }

    // 5. Alumni adds LIKE so LIKE has 2 vs FUNNY 1 -> topReactions leads with LIKE
    await fetch(`${baseUrl}/auth/csrf`, reqOpts(alumniJar, 'GET')).then((r) => mergeCookies(alumniJar, r))
    const alumniLikeRes = await fetch(`${baseUrl}/posts/${post.id}/likes`, reqOpts(alumniJar, 'POST'))
    assert.equal(alumniLikeRes.status, 200)
    const alumniLikeJson = await alumniLikeRes.json()
    assert.equal(alumniLikeJson.data.reaction, 'LIKE')
    assert.equal(alumniLikeJson.data.totalReactions, 3)
    assert.equal(alumniLikeJson.data.topReactions[0].type, 'LIKE')
    assert.equal(alumniLikeJson.data.topReactions[0].count, 2)

    // 6. Feed serialization includes persisted reaction fields
    const feedRes = await fetch(`${baseUrl}/posts?limit=15`, reqOpts(studentJar, 'GET'))
    assert.equal(feedRes.status, 200)
    const feedJson = await feedRes.json()
    const loadedPost = feedJson.data.find((p) => p.id === post.id)
    assert.ok(loadedPost)
    assert.equal(loadedPost.myReaction, 'FUNNY')
    assert.equal(loadedPost.totalReactions, 3)
    assert.equal(loadedPost.topReactions[0].type, 'LIKE')

    // 7. Student toggles FUNNY off cleanly -> removed
    const removeRes = await fetch(
      `${baseUrl}/posts/${post.id}/likes`,
      reqOpts(studentJar, 'POST', { type: 'FUNNY' }),
    )
    assert.equal(removeRes.status, 200)
    const removeJson = await removeRes.json()
    assert.equal(removeJson.data.liked, false)
    assert.equal(removeJson.data.reaction, null)
    assert.equal(removeJson.data.totalReactions, 2)
  })
})
