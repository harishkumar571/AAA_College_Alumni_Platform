import 'dotenv/config'
import { z } from 'zod'

const optionalCredential = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().min(1).optional(),
)

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  FRONTEND_URL: z.string().url().default('http://localhost:5173'),
  ADMIN_URL: z.string().url().default('http://localhost:5175'),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default('1h'),
  CLOUDINARY_CLOUD_NAME: optionalCredential,
  CLOUDINARY_API_KEY: optionalCredential,
  CLOUDINARY_API_SECRET: optionalCredential,
}).superRefine((values, context) => {
  const cloudinaryFields = [
    values.CLOUDINARY_CLOUD_NAME,
    values.CLOUDINARY_API_KEY,
    values.CLOUDINARY_API_SECRET,
  ]
  const configuredCount = cloudinaryFields.filter(Boolean).length

  if (configuredCount !== 0 && configuredCount !== cloudinaryFields.length) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['CLOUDINARY_CLOUD_NAME'],
      message: 'Set all Cloudinary credentials together or leave all three empty',
    })
  }
})

const parsed = envSchema.safeParse(process.env)
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.issues.map(({ path, message }) => `${path.join('.')}: ${message}`).join('; '))
  process.exit(1)
}

export const env = parsed.data
