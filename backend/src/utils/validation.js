import { z } from 'zod'

export function isHttpUrl(value) {
  try {
    const { protocol } = new URL(value)
    return protocol === 'http:' || protocol === 'https:'
  } catch {
    return false
  }
}

export function httpUrlSchema(maxLength = 1000) {
  return z
    .string()
    .trim()
    .url()
    .max(maxLength)
    .refine(isHttpUrl, { message: 'URL must start with http:// or https://' })
}
