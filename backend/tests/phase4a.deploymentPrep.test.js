import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { createApp } from '../src/app.js'
import { env, isDevOtpBypassEnabled, isOpenLocalRegistrationEnabled } from '../src/config/env.js'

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

test('Render blueprint uses Prisma generate/deploy, /api/health check, and disables dev bypasses', () => {
  const renderYamlPath = path.resolve(import.meta.dirname, '../../render.yaml')
  const raw = fs.readFileSync(renderYamlPath, 'utf8')
  assert.match(raw, /buildCommand:\s*npm ci --include=dev && npm --workspace backend run db:generate && npm --workspace backend run db:deploy/)
  assert.match(raw, /startCommand:\s*npm --workspace backend run start/)
  assert.match(raw, /healthCheckPath:\s*\/api\/health/)
  assert.match(raw, /key:\s*ALLOW_DEV_REGISTRATION_WITHOUT_OTP\s+value:\s*"false"/)
  assert.match(raw, /key:\s*ENABLE_ADMIN_PORTAL\s+value:\s*"false"/)
})

test('Production app enables trust proxy, supports CORS_ORIGINS, and enforces disabled dev bypasses', async () => {
  const prevEnv = env.NODE_ENV
  const prevCors = env.CORS_ORIGINS
  try {
    env.NODE_ENV = 'production'
    env.CORS_ORIGINS = 'https://preview.example.vercel.app'
    assert.equal(isDevOtpBypassEnabled(), false)
    assert.equal(isOpenLocalRegistrationEnabled(), false)

    const prodApp = createApp()
    assert.equal(prodApp.get('trust proxy'), 1)

    const server = await new Promise((resolve) => {
      const instance = prodApp.listen(0, '127.0.0.1', () => resolve(instance))
    })
    try {
      const { port } = server.address()
      const ok = await fetch(`http://127.0.0.1:${port}/api/auth/csrf`, {
        headers: { Origin: 'https://preview.example.vercel.app' },
      })
      assert.equal(ok.headers.get('access-control-allow-origin'), 'https://preview.example.vercel.app')

      const blocked = await fetch(`http://127.0.0.1:${port}/api/auth/csrf`, {
        headers: { Origin: 'https://untrusted.example.com' },
      })
      assert.equal(blocked.headers.get('access-control-allow-origin'), null)
    } finally {
      await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
    }
  } finally {
    env.NODE_ENV = prevEnv
    env.CORS_ORIGINS = prevCors
  }
})
