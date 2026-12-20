export function rateLimit({ windowMs = 15 * 60 * 1000, limit = 10 } = {}) {
  const buckets = new Map()
  return (req, res, next) => {
    const now = Date.now()
    const key = req.ip ?? req.socket.remoteAddress ?? 'unknown'
    const current = buckets.get(key)
    const bucket = !current || current.expiresAt <= now ? { count: 0, expiresAt: now + windowMs } : current
    bucket.count += 1
    buckets.set(key, bucket)
    if (buckets.size > 10000) {
      for (const [ip, entry] of buckets) if (entry.expiresAt <= now) buckets.delete(ip)
    }
    res.setHeader('RateLimit-Limit', limit)
    res.setHeader('RateLimit-Remaining', Math.max(0, limit - bucket.count))
    if (bucket.count > limit) {
      res.setHeader('Retry-After', Math.ceil((bucket.expiresAt - now) / 1000))
      return res.status(429).json({ error: 'Too many attempts; please try again later' })
    }
    next()
  }
}
