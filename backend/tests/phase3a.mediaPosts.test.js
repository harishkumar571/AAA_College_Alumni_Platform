import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createApp } from '../src/app.js'
import cloudinary from '../src/config/cloudinary.js'
import { prisma } from '../src/config/database.js'
import { deletePost } from '../src/controllers/posts.controller.js'
import { cleanupTempUpload } from '../src/middleware/postMediaUpload.js'
import { deleteCloudinaryAsset } from '../src/services/cloudinary.service.js'
import { detectPostImageBuffer, inspectPostVideoFile } from '../src/utils/mediaValidation.js'
import { hashPassword } from '../src/utils/password.js'

// 1x1 PNG (67 bytes)
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
  'base64',
)

// 1s valid H.264 64x64 MP4 generated cleanly with ffmpeg (2,246 bytes)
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

async function uploadMediaFile(baseUrl, jar, buffer, filename, mimeType) {
  const form = new FormData()
  form.append('file', new Blob([buffer], { type: mimeType }), filename)
  const cookieStr = Object.entries(jar).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ')
  return fetch(`${baseUrl}/media/post-media`, {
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

test('detectPostImageBuffer and inspectPostVideoFile validate signatures, dimensions, and duration bounds', async () => {
  const imgMeta = detectPostImageBuffer(TINY_PNG)
  assert.deepEqual(imgMeta, { mimeType: 'image/png', width: 1, height: 1 })
  assert.equal(detectPostImageBuffer(Buffer.from('GIF89a1234567890')), null)

  // Valid 1s MP4 passes
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'p3a-unit-'))
  try {
    const validMp4Path = path.join(tmpDir, 'ok.mp4')
    await fs.writeFile(validMp4Path, TINY_MP4)
    const videoMeta = await inspectPostVideoFile(validMp4Path, 'video/mp4')
    assert.equal(videoMeta.mimeType, 'video/mp4')
    assert.ok(videoMeta.durationSeconds > 0 && videoMeta.durationSeconds <= 2)

    // Craft MP4 with mvhd duration > 60s (90 seconds)
    const overMp4 = Buffer.from(TINY_MP4)
    const mvhdPos = overMp4.indexOf('mvhd')
    assert.ok(mvhdPos > 0)
    // mvhd header: 'mvhd' (4) + version/flags (4) + creation (4) + mod (4) + timescale (4) + duration (4)
    const timescale = overMp4.readUInt32BE(mvhdPos + 16)
    overMp4.writeUInt32BE(timescale * 90, mvhdPos + 20)
    const overMp4Path = path.join(tmpDir, 'too-long.mp4')
    await fs.writeFile(overMp4Path, overMp4)

    await assert.rejects(
      () => inspectPostVideoFile(overMp4Path, 'video/mp4'),
      (error) => error.statusCode === 400 && /60 seconds/i.test(error.message),
    )

    // cleanupTempUpload deletes files without throwing if already missing
    await cleanupTempUpload({ path: validMp4Path })
    await assert.rejects(() => fs.stat(validMp4Path))
    await cleanupTempUpload({ path: validMp4Path })
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true })
  }
})

test('Phase 3A live Cloudinary & PostgreSQL media posts, limits, privacy, ownership, and cleanup', async () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
  const password = 'MediaPostTest!2026'
  const passwordHash = await hashPassword(password)

  const adminEmail = `p3a-admin-${suffix}@example.edu`
  const alumniEmail = `p3a-alumni-${suffix}@aaacet.ac.in`
  const otherAlumniEmail = `p3a-alumni2-${suffix}@aaacet.ac.in`
  const studentEmail = `p3a-student-${suffix}@aaacet.ac.in`

  const [adminUser, alumniUser, otherAlumniUser, studentUser] = await Promise.all([
    prisma.user.create({
      data: { name: 'P3A Admin', email: adminEmail, passwordHash, role: 'ADMIN', canPublish: true },
    }),
    prisma.user.create({
      data: {
        name: 'P3A Alumni',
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
        name: 'P3A Other Alumni',
        email: otherAlumniEmail,
        passwordHash,
        role: 'ALUMNI',
        alumniVerified: true,
        canPublish: true,
      },
    }),
    prisma.user.create({
      data: {
        name: 'P3A Student',
        email: studentEmail,
        passwordHash,
        role: 'STUDENT',
        canPublish: false,
        department: 'CSE',
      },
    }),
  ])

  const userIds = [adminUser.id, alumniUser.id, otherAlumniUser.id, studentUser.id]
  const cloudCleanupList = []
  const createdMediaIds = []

  try {
    await withTestServer(async (baseUrl) => {
      // Login admin, alumni, otherAlumni, student
      const adminJar = {}
      mergeCookies(adminJar, await fetch(`${baseUrl}/admin/auth/csrf`, adminOpts(adminJar, 'GET')))
      assert.equal(
        (await fetch(`${baseUrl}/admin/auth/login`, adminOpts(adminJar, 'POST', { email: adminEmail, password })).then((r) => { mergeCookies(adminJar, r); return r.status })),
        200,
      )

      const alumniJar = {}
      mergeCookies(alumniJar, await fetch(`${baseUrl}/auth/csrf`, memberOpts(alumniJar, 'GET')))
      assert.equal(
        (await fetch(`${baseUrl}/auth/login`, memberOpts(alumniJar, 'POST', { email: alumniEmail, password })).then((r) => { mergeCookies(alumniJar, r); return r.status })),
        200,
      )

      const otherAlumniJar = {}
      mergeCookies(otherAlumniJar, await fetch(`${baseUrl}/auth/csrf`, memberOpts(otherAlumniJar, 'GET')))
      assert.equal(
        (await fetch(`${baseUrl}/auth/login`, memberOpts(otherAlumniJar, 'POST', { email: otherAlumniEmail, password })).then((r) => { mergeCookies(otherAlumniJar, r); return r.status })),
        200,
      )

      const studentJar = {}
      mergeCookies(studentJar, await fetch(`${baseUrl}/auth/csrf`, memberOpts(studentJar, 'GET')))
      assert.equal(
        (await fetch(`${baseUrl}/auth/login`, memberOpts(studentJar, 'POST', { email: studentEmail, password })).then((r) => { mergeCookies(studentJar, r); return r.status })),
        200,
      )

      // 1. Unauthenticated & unauthorized student upload rejected
      const unauthUp = await uploadMediaFile(baseUrl, {}, TINY_PNG, 'a.png', 'image/png')
      assert.equal(unauthUp.status, 401)

      const studentUp = await uploadMediaFile(baseUrl, studentJar, TINY_PNG, 'a.png', 'image/png')
      assert.equal(studentUp.status, 403)

      // 2. Spoofed / invalid file rejected (text claiming image/png -> 415; unsupported extension -> 415)
      const spoofedUp = await uploadMediaFile(baseUrl, alumniJar, Buffer.from('<script>alert(1)</script>'), 'bad.png', 'image/png')
      assert.equal(spoofedUp.status, 415)

      const gifUp = await uploadMediaFile(baseUrl, alumniJar, Buffer.from('GIF89a'), 'anim.gif', 'image/gif')
      assert.equal(gifUp.status, 415)

      // 3. Oversized image (> 5 MB) rejected with 413
      const oversizedImage = Buffer.concat([TINY_PNG, Buffer.alloc(5 * 1024 * 1024 + 1024)])
      const overUp = await uploadMediaFile(baseUrl, alumniJar, oversizedImage, 'huge.png', 'image/png')
      assert.equal(overUp.status, 413)

      // 4. Signed Cloudinary multi-image upload (2 images) + authenticated delivery verification
      const img1Res = await uploadMediaFile(baseUrl, alumniJar, TINY_PNG, 'campus1.png', 'image/png')
      assert.equal(img1Res.status, 201)
      const img1 = (await img1Res.json()).data
      createdMediaIds.push(img1.id)

      const img2Res = await uploadMediaFile(baseUrl, alumniJar, TINY_PNG, 'campus2.png', 'image/png')
      assert.equal(img2Res.status, 201)
      const img2 = (await img2Res.json()).data
      createdMediaIds.push(img2.id)

      const imgDbRows = await prisma.media.findMany({ where: { id: { in: [img1.id, img2.id] } } })
      for (const row of imgDbRows) {
        assert.equal(row.deliveryType, 'authenticated')
        cloudCleanupList.push({ publicId: row.publicId, type: row.type, deliveryType: row.deliveryType })
      }

      // Signed URL works (HTTP 200), raw unsigned URL returns 401
      assert.equal((await fetch(img1.url)).status, 200)
      const unsignedImgUrl = cloudinary.url(imgDbRows[0].publicId, {
        resource_type: 'image',
        type: 'authenticated',
        secure: true,
        sign_url: false,
      })
      assert.equal((await fetch(unsignedImgUrl)).status, 401)

      // 5. Asset ownership enforcement: other alumni cannot attach img1
      const stealAttempt = await fetch(
        `${baseUrl}/posts`,
        memberOpts(otherAlumniJar, 'POST', { body: 'Steal attempt', mediaIds: [img1.id] }),
      )
      assert.equal(stealAttempt.status, 403)

      // 6. Image-only / multi-image post creation (empty body works when media attached)
      const imgPostRes = await fetch(
        `${baseUrl}/posts`,
        memberOpts(alumniJar, 'POST', { category: 'MEDIA', body: '', mediaIds: [img1.id, img2.id] }),
      )
      assert.equal(imgPostRes.status, 201)
      const imgPost = (await imgPostRes.json()).data
      assert.equal(imgPost.media.length, 2)
      assert.equal(imgPost.media[0].displayOrder, 0)
      assert.equal(imgPost.media[1].displayOrder, 1)

      // Cannot mix image + video or reuse already-attached img1
      const reuseAttempt = await fetch(
        `${baseUrl}/posts`,
        memberOpts(alumniJar, 'POST', { body: 'Reuse attempt', mediaIds: [img1.id] }),
      )
      assert.equal(reuseAttempt.status, 409)

      // 7. Signed Cloudinary video upload + text-with-video post + poster thumbnail
      const vidRes = await uploadMediaFile(baseUrl, alumniJar, TINY_MP4, 'demo.mp4', 'video/mp4')
      assert.equal(vidRes.status, 201)
      const vid = (await vidRes.json()).data
      createdMediaIds.push(vid.id)
      const vidDbRow = await prisma.media.findUnique({ where: { id: vid.id } })
      assert.equal(vidDbRow.deliveryType, 'authenticated')
      cloudCleanupList.push({ publicId: vidDbRow.publicId, type: vidDbRow.type, deliveryType: vidDbRow.deliveryType })

      assert.ok(vid.url.includes('https://'))
      assert.ok(vid.posterUrl && vid.posterUrl.includes('https://'))
      assert.equal((await fetch(vid.url)).status, 200)
      assert.equal((await fetch(vid.posterUrl)).status, 200)
      const unsignedVidUrl = cloudinary.url(vidDbRow.publicId, {
        resource_type: 'video',
        type: 'authenticated',
        secure: true,
        sign_url: false,
      })
      assert.equal((await fetch(unsignedVidUrl)).status, 401)

      // Mixing image + video rejected (test unattached img3 + vid)
      const img3Res = await uploadMediaFile(baseUrl, alumniJar, TINY_PNG, 'unattached.png', 'image/png')
      assert.equal(img3Res.status, 201)
      const img3 = (await img3Res.json()).data
      createdMediaIds.push(img3.id)
      const img3Db = await prisma.media.findUnique({ where: { id: img3.id } })
      cloudCleanupList.push({ publicId: img3Db.publicId, type: img3Db.type, deliveryType: img3Db.deliveryType })

      const mixAttempt = await fetch(
        `${baseUrl}/posts`,
        memberOpts(alumniJar, 'POST', { body: 'Mixed media', mediaIds: [img3.id, vid.id] }),
      )
      assert.equal(mixAttempt.status, 400)

      // Remove unattached img3 cleanly via DELETE /api/media/:mediaId (only owner allowed)
      const otherDelAttempt = await fetch(`${baseUrl}/media/${img3.id}`, memberOpts(otherAlumniJar, 'DELETE'))
      assert.equal(otherDelAttempt.status, 403)
      const cleanDelRes = await fetch(`${baseUrl}/media/${img3.id}`, memberOpts(alumniJar, 'DELETE'))
      assert.equal(cleanDelRes.status, 204)

      const vidPostRes = await fetch(
        `${baseUrl}/posts`,
        memberOpts(alumniJar, 'POST', {
          title: 'Alumni Demo Video',
          body: 'Watch the alumni showcase clip.',
          category: 'NORMAL',
          mediaIds: [vid.id],
        }),
      )
      assert.equal(vidPostRes.status, 201)
      const vidPost = (await vidPostRes.json()).data
      assert.equal(vidPost.media.length, 1)
      assert.equal(vidPost.media[0].type, 'VIDEO')

      // Existing text-only post continues working
      const textPostRes = await fetch(
        `${baseUrl}/posts`,
        memberOpts(alumniJar, 'POST', { body: 'Text-only alumni announcement.', category: 'NORMAL' }),
      )
      assert.equal(textPostRes.status, 201)

      // 8. Student feed visibility, likes, comments, and persistence after logout/login
      const feedRes = await fetch(`${baseUrl}/posts`, memberOpts(studentJar, 'GET'))
      assert.equal(feedRes.status, 200)
      const feedData = (await feedRes.json()).data
      const seenImgPost = feedData.find((p) => p.id === imgPost.id)
      const seenVidPost = feedData.find((p) => p.id === vidPost.id)
      assert.ok(seenImgPost && seenImgPost.media.length === 2)
      assert.ok(seenVidPost && seenVidPost.media.length === 1 && seenVidPost.media[0].posterUrl)

      assert.equal((await fetch(`${baseUrl}/posts/${vidPost.id}/likes`, memberOpts(studentJar, 'POST'))).status, 200)
      assert.equal(
        (await fetch(`${baseUrl}/posts/${vidPost.id}/comments`, memberOpts(studentJar, 'POST', { body: 'Great demo video!' }))).status,
        201,
      )

      await fetch(`${baseUrl}/auth/logout`, memberOpts(studentJar, 'POST'))
      const studentJar2 = {}
      mergeCookies(studentJar2, await fetch(`${baseUrl}/auth/csrf`, memberOpts(studentJar2, 'GET')))
      assert.equal(
        (await fetch(`${baseUrl}/auth/login`, memberOpts(studentJar2, 'POST', { email: studentEmail, password })).then((r) => { mergeCookies(studentJar2, r); return r.status })),
        200,
      )
      const persistedFeed = (await (await fetch(`${baseUrl}/posts`, memberOpts(studentJar2, 'GET'))).json()).data
      const persistedVid = persistedFeed.find((p) => p.id === vidPost.id)
      assert.equal(persistedVid.likedByMe, true)
      assert.equal(persistedVid._count.likes, 1)
      assert.equal(persistedVid._count.comments, 1)

      // 9. Post deletion deletes DB rows and Cloudinary assets cleanly
      const delVidPost = await fetch(`${baseUrl}/posts/${vidPost.id}`, memberOpts(alumniJar, 'DELETE'))
      assert.equal(delVidPost.status, 204)
      assert.equal(await prisma.media.findUnique({ where: { id: vid.id } }), null)
      await assert.rejects(
        () => cloudinary.api.resource(vidDbRow.publicId, { resource_type: 'video', type: 'authenticated' }),
        (err) => (err?.error?.http_code ?? err?.http_code) === 404,
      )

      // 10. Suspended account upload rejection (preserve remaining posts/media)
      const denyRes = await fetch(
        `${baseUrl}/admin/members/${alumniUser.id}/deny`,
        adminOpts(adminJar, 'PATCH', { reason: 'Suspend media upload check' }),
      )
      assert.equal(denyRes.status, 200)
      const suspendedUpload = await uploadMediaFile(baseUrl, alumniJar, TINY_PNG, 'blocked.png', 'image/png')
      assert.equal(suspendedUpload.status, 401)
      // Historical multi-image post preserved in DB even after account denial
      assert.ok(await prisma.post.findUnique({ where: { id: imgPost.id } }))
    })
  } finally {
    for (const item of cloudCleanupList) {
      await deleteCloudinaryAsset(item.publicId, {
        type: item.type,
        deliveryType: item.deliveryType,
      }).catch(() => {})
    }
    await prisma.notification.deleteMany({ where: { OR: [{ recipientId: { in: userIds } }, { actorId: { in: userIds } }] } })
    await prisma.comment.deleteMany({ where: { authorId: { in: userIds } } })
    await prisma.like.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.media.deleteMany({ where: { ownerId: { in: userIds } } })
    await prisma.post.deleteMany({ where: { authorId: { in: userIds } } })
    await prisma.authSession.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  }
})

test('deletePost succeeds even if Cloudinary asset destruction throws a transient error', async (t) => {
  const prevFindUnique = prisma.post.findUnique
  const prevTx = prisma.$transaction
  const prevCount = prisma.media.count

  t.after(() => {
    prisma.post.findUnique = prevFindUnique
    prisma.$transaction = prevTx
    prisma.media.count = prevCount
  })

  prisma.post.findUnique = async () => ({
    id: '00000000-0000-0000-0000-000000000010',
    authorId: '00000000-0000-0000-0000-000000000001',
    media: [{ id: 'm1', publicId: 'non-existent-id', type: 'IMAGE', deliveryType: 'authenticated' }],
  })
  prisma.$transaction = async (cb) =>
    cb({
      media: { deleteMany: async () => ({ count: 1 }) },
      post: { delete: async () => ({ id: '00000000-0000-0000-0000-000000000010' }) },
    })
  prisma.media.count = async () => {
    throw new Error('Simulated Cloudinary/network transient error')
  }

  let endedStatus = null
  await deletePost(
    { params: { postId: '00000000-0000-0000-0000-000000000010' }, user: { sub: '00000000-0000-0000-0000-000000000001', role: 'ALUMNI' } },
    { status: (code) => ({ end: () => { endedStatus = code } }) },
  )
  assert.equal(endedStatus, 204)
})
