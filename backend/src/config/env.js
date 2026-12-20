import 'dotenv/config'
import { z } from 'zod'

const optionalCredential = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().min(1).optional(),
)

const optionalOriginList = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().optional(),
)

const optionalRegistrationMode = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.enum(['direct', 'allowlist']).optional(),
)

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  FRONTEND_URL: z.string().url().default('http://localhost:5173'),
  CORS_ORIGINS: optionalOriginList,
  ADMIN_URL: z.string().url().default('http://localhost:5175'),
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).optional(),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default('1h'),
  REGISTRATION_MODE: optionalRegistrationMode,
  ALLOW_DEV_REGISTRATION_WITHOUT_OTP: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((value) => value === 'true'),
  ALLOW_OPEN_LOCAL_REGISTRATION: z
    .enum(['true', 'false'])
    .optional(),
  ENABLE_ADMIN_PORTAL: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((value) => value === 'true'),
  CLOUDINARY_CLOUD_NAME: optionalCredential,
  CLOUDINARY_API_KEY: optionalCredential,
  CLOUDINARY_API_SECRET: optionalCredential,
}).superRefine((values, context) => {
  if (values.NODE_ENV === 'production' && values.ALLOW_DEV_REGISTRATION_WITHOUT_OTP) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['ALLOW_DEV_REGISTRATION_WITHOUT_OTP'],
      message: 'ALLOW_DEV_REGISTRATION_WITHOUT_OTP cannot be enabled in production',
    })
  }
  if (values.NODE_ENV === 'production' && values.ALLOW_OPEN_LOCAL_REGISTRATION === 'true') {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['ALLOW_OPEN_LOCAL_REGISTRATION'],
      message: 'ALLOW_OPEN_LOCAL_REGISTRATION cannot be enabled in production',
    })
  }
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

export function validateEnv(rawEnv) {
  return envSchema.safeParse(rawEnv)
}

const parsed = validateEnv(process.env)
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.issues.map(({ path, message }) => `${path.join('.')}: ${message}`).join('; '))
  process.exit(1)
}

export const env = parsed.data

export function isDevOtpBypassEnabled() {
  if (env.NODE_ENV === 'production') return false
  return Boolean(env.ALLOW_DEV_REGISTRATION_WITHOUT_OTP)
}

export function isOpenLocalRegistrationEnabled() {
  if (env.NODE_ENV === 'production') return false
  if (env.ALLOW_OPEN_LOCAL_REGISTRATION !== undefined) {
    return env.ALLOW_OPEN_LOCAL_REGISTRATION === 'true'
  }
  return true
}

export function isDirectRegistrationEnabled() {
  if (env.REGISTRATION_MODE !== undefined) {
    return env.REGISTRATION_MODE === 'direct'
  }
  return isOpenLocalRegistrationEnabled()
}
