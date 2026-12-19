import { deleteCloudinaryImage, uploadImageBuffer } from '../src/services/cloudinary.service.js'
import { env } from '../src/config/env.js'

const tinyPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
  'base64',
)

let asset
let failed = false

try {
  asset = await uploadImageBuffer(tinyPng)
  console.log('Cloudinary image upload succeeded')
} catch (error) {
  failed = true
  let safeMessage = String(error.message ?? '')
  for (const secret of [env.CLOUDINARY_API_SECRET, env.CLOUDINARY_API_KEY]) {
    if (secret) safeMessage = safeMessage.replaceAll(secret, '[redacted]')
  }
  safeMessage = safeMessage.replace(/https?:\/\/\S+/g, '[provider URL]').slice(0, 240)
  console.error('Cloudinary image upload failed', {
    name: error.name,
    httpCode: error.http_code ?? error.error?.http_code ?? null,
    code: error.code ?? null,
    message: safeMessage,
  })
} finally {
  if (asset?.publicId) {
    try {
      const result = await deleteCloudinaryImage(asset.publicId)
      if (result.result !== 'ok' && result.result !== 'not found') {
        failed = true
        console.error('Cloudinary test image cleanup was not confirmed')
      }
    } catch {
      failed = true
      console.error('Cloudinary test image cleanup failed')
    }
  }
}

process.exit(failed ? 1 : 0)
