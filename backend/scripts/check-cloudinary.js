import { verifyCloudinaryConnection } from '../src/services/cloudinary.service.js'

try {
  await verifyCloudinaryConnection()
  console.log('Cloudinary connection verified')
} catch (error) {
  console.error('Cloudinary connection failed', {
    name: error.name,
    httpCode: error.http_code ?? error.error?.http_code ?? null,
    code: error.code ?? null,
  })
  process.exitCode = 1
}
