import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { prisma } from '../src/config/database.js'
import { env, isDevOtpBypassEnabled, isDirectRegistrationEnabled, isOpenLocalRegistrationEnabled, validateEnv } from '../src/config/env.js'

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

function memberOpts(origin, jar, method = 'GET', bodyObj) {
  const cookieStr = Object.entries(jar).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ')
  const headers = {
    Origin: origin,
    Referer: `${origin}/`,
    Accept: 'application/json',
    ...(cookieStr ? { cookie: cookieStr } : {}),
  }
  if (method !== 'GET' && jar.csrfToken) headers['x-csrf-token'] = jar.csrfToken
  if (bodyObj !== undefined) headers['content-type'] = 'application/json'
  return { method, headers, ...(bodyObj !== undefined ? { body: JSON.stringify(bodyObj) } : {}) }
}

test('Vercel SPA fallback and same-origin /api proxy routing are configured in frontend/vercel.json', () => {
  const vercelPath = path.resolve(import.meta.dirname, '../../frontend/vercel.json')
  const config = JSON.parse(fs.readFileSync(vercelPath, 'utf8'))
  assert.ok(Array.isArray(config.rewrites))
  assert.equal(config.rewrites.length >= 2, true)
  assert.equal(config.rewrites[0].source, '/api/:path*')
  assert.match(config.rewrites[0].destination, /^https:\/\/.+\/api\/:path\*$/)
  assert.equal(config.rewrites.at(-1).source, '/(.*)')
  assert.equal(config.rewrites.at(-1).destination, '/index.html')
})

test('Render blueprint uses Prisma generate/deploy, /api/health check, explicit REGISTRATION_MODE=direct, and disables dev bypasses', () => {
  const renderYamlPath = path.resolve(import.meta.dirname, '../../render.yaml')
  const raw = fs.readFileSync(renderYamlPath, 'utf8')
  assert.match(raw, /buildCommand:\s*npm ci --include=dev && npm --workspace backend run db:generate && npm --workspace backend run db:deploy/)
  assert.match(raw, /startCommand:\s*npm --workspace backend run start/)
  assert.match(raw, /healthCheckPath:\s*\/api\/health/)
  assert.match(raw, /key:\s*REGISTRATION_MODE\s+value:\s*direct/)
  assert.match(raw, /key:\s*ALLOW_DEV_REGISTRATION_WITHOUT_OTP\s+value:\s*"false"/)
  assert.match(raw, /key:\s*ENABLE_ADMIN_PORTAL\s+value:\s*"false"/)
})

test('Production app enables trust proxy, supports CORS_ORIGINS, validates REGISTRATION_MODE=direct, and enforces disabled dev bypasses', async () => {
  const prevEnv = env.NODE_ENV
  const prevCors = env.CORS_ORIGINS
  const prevMode = env.REGISTRATION_MODE
  const prevOtpBypass = env.ALLOW_DEV_REGISTRATION_WITHOUT_OTP
  const prevOpenLocal = env.ALLOW_OPEN_LOCAL_REGISTRATION
  const origin = 'https://preview.example.vercel.app'
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
  const studentEmail = `p4a.student-${suffix}@aaacet.ac.in`
  const alumniEmail = `p4a.alumni-${suffix}@aaacet.ac.in`
  const staffEmail = `p4a.staff-${suffix}@aaacet.ac.in`
  const emails = [studentEmail, alumniEmail, staffEmail]

  try {
    const validProdDirect = validateEnv({
      ...process.env,
      NODE_ENV: 'production',
      ALLOW_DEV_REGISTRATION_WITHOUT_OTP: 'false',
      ALLOW_OPEN_LOCAL_REGISTRATION: undefined,
      REGISTRATION_MODE: 'direct',
    })
    assert.equal(validProdDirect.success, true)

    env.NODE_ENV = 'production'
    env.CORS_ORIGINS = origin
    env.ALLOW_DEV_REGISTRATION_WITHOUT_OTP = false
    env.ALLOW_OPEN_LOCAL_REGISTRATION = undefined
    env.REGISTRATION_MODE = undefined
    assert.equal(isDevOtpBypassEnabled(), false)
    assert.equal(isOpenLocalRegistrationEnabled(), false)
    assert.equal(isDirectRegistrationEnabled(), false)

    // With explicit REGISTRATION_MODE=direct in production, direct Student/Alumni/Staff signup is enabled while dev bypass remains false
    env.REGISTRATION_MODE = 'direct'
    assert.equal(isDevOtpBypassEnabled(), false)
    assert.equal(isDirectRegistrationEnabled(), true)

    const prodApp = createApp()
    assert.equal(prodApp.get('trust proxy'), 1)

    const server = await new Promise((resolve) => {
      const instance = prodApp.listen(0, '127.0.0.1', () => resolve(instance))
    })
    try {
      const { port } = server.address()
      const baseUrl = `http://127.0.0.1:${port}/api`

      const ok = await fetch(`${baseUrl}/auth/csrf`, { headers: { Origin: origin } })
      assert.equal(ok.headers.get('access-control-allow-origin'), origin)

      const blocked = await fetch(`${baseUrl}/auth/csrf`, { headers: { Origin: 'https://untrusted.example.com' } })
      assert.equal(blocked.headers.get('access-control-allow-origin'), null)

      // Retired admin endpoints stay 404
      assert.equal((await fetch(`${baseUrl}/admin/metrics`)).status, 404)

      // Production config endpoint matches localhost direct signup UI
      const cfg = await (await fetch(`${baseUrl}/auth/registration/config`)).json()
      assert.equal(cfg.openRegistration, true)
      assert.equal(cfg.otpRequired, false)
      assert.equal(cfg.mode, 'production_direct')
      assert.deepEqual(cfg.allowedRoles, ['STUDENT', 'ALUMNI', 'STAFF'])

      // Allowlist mode toggles cleanly without changing NODE_ENV
      env.REGISTRATION_MODE = 'allowlist'
      const allowCfg = await (await fetch(`${baseUrl}/auth/registration/config`)).json()
      assert.equal(allowCfg.openRegistration, false)
      assert.equal(allowCfg.otpRequired, true)
      assert.equal(allowCfg.mode, 'email_otp')
      env.REGISTRATION_MODE = 'direct'

      const baseJar = {}
      mergeCookies(baseJar, await fetch(`${baseUrl}/auth/csrf`, memberOpts(origin, baseJar, 'GET')))

      // ADMIN role blocked on public register
      assert.equal(
        (await fetch(`${baseUrl}/auth/register`, memberOpts(origin, baseJar, 'POST', { name: 'Bad Admin', email: `bad-${suffix}@aaacet.ac.in`, role: 'ADMIN', password: 'ProdDirect!2026' }))).status,
        400,
      )

      // Direct Student registration + read-only publishing enforcement
      const stuJar = { csrfToken: baseJar.csrfToken }
      const stuRes = await fetch(
        `${baseUrl}/auth/register`,
        memberOpts(origin, stuJar, 'POST', {
          name: 'Prod Student',
          email: studentEmail,
          role: 'STUDENT',
          department: 'CSE',
          graduationYear: 2027,
          password: 'ProdDirect!2026',
        }),
      )
      assert.equal(stuRes.status, 201)
      mergeCookies(stuJar, stuRes)
      const stuUser = (await stuRes.json()).user
      assert.equal(stuUser.role, 'STUDENT')
      assert.equal(stuUser.canPublish, false)
      assert.equal((await fetch(`${baseUrl}/posts`, memberOpts(origin, stuJar, 'POST', { category: 'NORMAL', body: 'Student cannot publish' }))).status, 403)

      // Direct Alumni registration + publishing permission
      const alumJar = { csrfToken: baseJar.csrfToken }
      const alumRes = await fetch(
        `${baseUrl}/auth/register`,
        memberOpts(origin, alumJar, 'POST', {
          name: 'Prod Alumni',
          email: alumniEmail,
          role: 'ALUMNI',
          department: 'ECE',
          graduationYear: 2020,
          company: 'Acme Tech',
          jobTitle: 'Engineer',
          password: 'ProdDirect!2026',
        }),
      )
      assert.equal(alumRes.status, 201)
      mergeCookies(alumJar, alumRes)
      const alumUser = (await alumRes.json()).user
      assert.equal(alumUser.role, 'ALUMNI')
      assert.equal(alumUser.canPublish, true)
      assert.equal(alumUser.alumniVerified, false)
      assert.equal((await fetch(`${baseUrl}/posts`, memberOpts(origin, alumJar, 'POST', { category: 'NORMAL', body: 'Production alumni post works cleanly!' }))).status, 201)

      // Direct Staff registration + publishing permission
      const staffJar = { csrfToken: baseJar.csrfToken }
      const staffRes = await fetch(
        `${baseUrl}/auth/register`,
        memberOpts(origin, staffJar, 'POST', {
          name: 'Prod Staff',
          email: staffEmail,
          role: 'STAFF',
          department: 'IT',
          jobTitle: 'Professor',
          password: 'ProdDirect!2026',
        }),
      )
      assert.equal(staffRes.status, 201)
      mergeCookies(staffJar, staffRes)
      const staffUser = (await staffRes.json()).user
      assert.equal(staffUser.role, 'STAFF')
      assert.equal(staffUser.canPublish, true)
      assert.equal((await fetch(`${baseUrl}/posts`, memberOpts(origin, staffJar, 'POST', { category: 'NORMAL', body: 'Production staff announcement!' }))).status, 201)
    } finally {
      await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
    }
  } finally {
    env.NODE_ENV = prevEnv
    env.CORS_ORIGINS = prevCors
    env.REGISTRATION_MODE = prevMode
    env.ALLOW_DEV_REGISTRATION_WITHOUT_OTP = prevOtpBypass
    env.ALLOW_OPEN_LOCAL_REGISTRATION = prevOpenLocal
    const users = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true } })
    const userIds = users.map((u) => u.id)
    if (userIds.length > 0) {
      await prisma.post.deleteMany({ where: { authorId: { in: userIds } } })
      await prisma.authSession.deleteMany({ where: { userId: { in: userIds } } })
      await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    }
  }
})
