import { env } from '../config/env.js'
import { AppError } from '../utils/AppError.js'

let devOtpObserver = null

/**
 * Registers an in-memory observer for automated Node tests (never exposed over HTTP).
 */
export function setDevOtpObserver(observer) {
  devOtpObserver = typeof observer === 'function' ? observer : null
}

/**
 * Dispatches a registration verification OTP.
 * Production mode requires a configured email provider and never bypasses delivery.
 */
export async function sendRegistrationVerificationEmail({ email, code, expiresAt }) {
  if (env.NODE_ENV === 'production') {
    throw new AppError(
      'Email verification delivery is not configured for production. Configure an email provider before enabling public registration.',
      503,
    )
  }

  if (devOtpObserver) {
    devOtpObserver({ email, code, expiresAt })
  }

  if (env.NODE_ENV === 'development') {
    console.info(`[DEV EMAIL VERIFICATION] To: ${email} | Code: ${code} | Expires: ${expiresAt.toISOString()}`)
  }
}
