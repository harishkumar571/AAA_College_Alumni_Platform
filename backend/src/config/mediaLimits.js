function positiveInt(raw, fallback) {
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

export const mediaLimits = {
  imageMaxBytes: positiveInt(process.env.POST_IMAGE_MAX_BYTES, 5 * 1024 * 1024),
  imageMaxCount: positiveInt(process.env.POST_IMAGE_MAX_COUNT, 4),
  imageMimeTypes: new Set(['image/jpeg', 'image/png', 'image/webp']),
  videoMaxBytes: positiveInt(process.env.POST_VIDEO_MAX_BYTES, 30 * 1024 * 1024),
  videoMaxDurationSeconds: positiveInt(process.env.POST_VIDEO_MAX_DURATION_SECONDS, 60),
  videoMaxCount: positiveInt(process.env.POST_VIDEO_MAX_COUNT, 1),
  videoMimeTypes: new Set(['video/mp4', 'video/webm']),
}
