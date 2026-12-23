import fs from 'node:fs/promises'
import { mediaLimits } from '../config/mediaLimits.js'
import { AppError } from './AppError.js'

const JPEG_SOF_MARKERS = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])
const MP4_BRANDS = new Set([
  'isom',
  'iso2',
  'iso3',
  'iso4',
  'iso5',
  'iso6',
  'iso7',
  'iso8',
  'iso9',
  'mp41',
  'mp42',
  'mp71',
  'avc1',
  'hvc1',
  'hev1',
  'av01',
  'vp09',
  'dash',
  'M4V ',
  'M4A ',
  'qt  ',
  'mmp4',
  '3gp4',
  '3gp5',
  '3gp6',
  '3g2a',
  'f4v ',
  'kddi',
  'MSNV',
  'NDXC',
  'XAVC',
])
const UINT32_MAX = 0xffffffff
const UINT64_MAX = 0xffffffffffffffffn

function parsePngDimensions(buf) {
  if (buf.length < 24 || buf.toString('ascii', 12, 16) !== 'IHDR') return { width: null, height: null }
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

function parseJpegDimensions(buf) {
  let offset = 2
  while (offset + 8 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset += 1
      continue
    }
    const marker = buf[offset + 1]
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2
      continue
    }
    if (offset + 4 >= buf.length) break
    const segLength = buf.readUInt16BE(offset + 2)
    if (segLength < 2) break
    if (JPEG_SOF_MARKERS.has(marker) && offset + 9 < buf.length) {
      return {
        height: buf.readUInt16BE(offset + 5),
        width: buf.readUInt16BE(offset + 7),
      }
    }
    offset += 2 + segLength
  }
  return { width: null, height: null }
}

function parseWebpDimensions(buf) {
  if (buf.length < 30) return { width: null, height: null }
  const chunk = buf.toString('ascii', 12, 16)
  if (chunk === 'VP8X' && buf.length >= 30) {
    const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16))
    const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16))
    return { width, height }
  }
  if (chunk === 'VP8L' && buf.length >= 25) {
    const bits = buf.readUInt32LE(21)
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
  }
  if (chunk === 'VP8 ' && buf.length >= 30 && buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a) {
    return {
      width: buf.readUInt16LE(26) & 0x3fff,
      height: buf.readUInt16LE(28) & 0x3fff,
    }
  }
  return { width: null, height: null }
}

export function detectPostImageBuffer(buf) {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mimeType: 'image/png', ...parsePngDimensions(buf) }
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mimeType: 'image/jpeg', ...parseJpegDimensions(buf) }
  }
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return { mimeType: 'image/webp', ...parseWebpDimensions(buf) }
  }
  return null
}

export async function inspectPostImageFile(filePath, declaredMime) {
  const fh = await fs.open(filePath, 'r')
  try {
    const buf = Buffer.alloc(65536)
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0)
    const head = buf.subarray(0, bytesRead)
    const detected = detectPostImageBuffer(head)
    if (!detected || !mediaLimits.imageMimeTypes.has(detected.mimeType) || detected.mimeType !== declaredMime) {
      throw new AppError('The uploaded file is not a valid JPG, PNG, or WebP image', 415)
    }
    return detected
  } finally {
    await fh.close()
  }
}

async function readRange(fh, offset, length) {
  if (!Number.isFinite(length) || length <= 0) return Buffer.alloc(0)
  const buf = Buffer.alloc(length)
  const { bytesRead } = await fh.read(buf, 0, length, offset)
  return buf.subarray(0, bytesRead)
}

async function readBoxHeader(fh, offset, limitEnd) {
  if (offset + 8 > limitEnd) return null
  const header = await readRange(fh, offset, Math.min(16, limitEnd - offset))
  if (header.length < 8) return null
  let size = header.readUInt32BE(0)
  const type = header.toString('ascii', 4, 8)
  let headerSize = 8
  if (size === 1) {
    if (header.length < 16) return null
    const bigSize = header.readBigUInt64BE(8)
    if (bigSize > BigInt(Number.MAX_SAFE_INTEGER)) return null
    size = Number(bigSize)
    headerSize = 16
  } else if (size === 0) {
    size = limitEnd - offset
  }
  if (!Number.isFinite(size) || size < headerSize || offset + size > limitEnd) return null
  return {
    type,
    size,
    headerSize,
    contentStart: offset + headerSize,
    boxEnd: offset + size,
  }
}

function isKnownMp4Brand(brand) {
  if (!brand || brand.length !== 4) return false
  return MP4_BRANDS.has(brand) || brand.startsWith('iso') || brand.startsWith('mp4') || brand.startsWith('3gp')
}

async function isValidFtypBox(fh, contentStart, boxEnd) {
  const ftypBody = await readRange(fh, contentStart, Math.min(256, boxEnd - contentStart))
  if (ftypBody.length < 8) return false
  const majorBrand = ftypBody.subarray(0, 4).toString('ascii')
  if (isKnownMp4Brand(majorBrand)) return true
  for (let i = 8; i + 4 <= ftypBody.length; i += 4) {
    if (isKnownMp4Brand(ftypBody.subarray(i, i + 4).toString('ascii'))) return true
  }
  return false
}

function parseMvhdBox(buf) {
  if (buf.length < 4) return { timescale: 0, seconds: null }
  const version = buf[0]
  if (version === 0 && buf.length >= 20) {
    const timescale = buf.readUInt32BE(12)
    const rawDuration = buf.readUInt32BE(16)
    const valid = timescale > 0 && rawDuration > 0 && rawDuration !== UINT32_MAX
    return { timescale, seconds: valid ? rawDuration / timescale : null }
  }
  if (version === 1 && buf.length >= 32) {
    const timescale = buf.readUInt32BE(20)
    const rawDuration = buf.readBigUInt64BE(24)
    const valid = timescale > 0 && rawDuration > 0n && rawDuration !== UINT64_MAX
    return { timescale, seconds: valid ? Number(rawDuration) / timescale : null }
  }
  return { timescale: 0, seconds: null }
}

function parseMehdBox(buf, mvhdTimescale) {
  if (!mvhdTimescale || mvhdTimescale <= 0 || buf.length < 8) return null
  const version = buf[0]
  if (version === 0 && buf.length >= 8) {
    const raw = buf.readUInt32BE(4)
    return raw > 0 && raw !== UINT32_MAX ? raw / mvhdTimescale : null
  }
  if (version === 1 && buf.length >= 12) {
    const raw = buf.readBigUInt64BE(4)
    return raw > 0n && raw !== UINT64_MAX ? Number(raw) / mvhdTimescale : null
  }
  return null
}

function parseTrexBox(buf) {
  if (buf.length < 16) return null
  const trackId = buf.readUInt32BE(4)
  const defaultSampleDuration = buf.readUInt32BE(12)
  return { trackId, defaultSampleDuration }
}

function parseTkhdBox(buf, mvhdTimescale) {
  if (buf.length < 24) return { trackId: null, seconds: null }
  const version = buf[0]
  if (version === 0 && buf.length >= 24) {
    const trackId = buf.readUInt32BE(12)
    const raw = buf.readUInt32BE(20)
    const valid = mvhdTimescale > 0 && raw > 0 && raw !== UINT32_MAX
    return { trackId, seconds: valid ? raw / mvhdTimescale : null }
  }
  if (version === 1 && buf.length >= 36) {
    const trackId = buf.readUInt32BE(20)
    const raw = buf.readBigUInt64BE(28)
    const valid = mvhdTimescale > 0 && raw > 0n && raw !== UINT64_MAX
    return { trackId, seconds: valid ? Number(raw) / mvhdTimescale : null }
  }
  return { trackId: null, seconds: null }
}

function parseMdhdBox(buf) {
  if (buf.length < 20) return { timescale: 0, seconds: null }
  const version = buf[0]
  if (version === 0 && buf.length >= 20) {
    const timescale = buf.readUInt32BE(12)
    const raw = buf.readUInt32BE(16)
    const valid = timescale > 0 && raw > 0 && raw !== UINT32_MAX
    return { timescale, seconds: valid ? raw / timescale : null }
  }
  if (version === 1 && buf.length >= 32) {
    const timescale = buf.readUInt32BE(20)
    const raw = buf.readBigUInt64BE(24)
    const valid = timescale > 0 && raw > 0n && raw !== UINT64_MAX
    return { timescale, seconds: valid ? Number(raw) / timescale : null }
  }
  return { timescale: 0, seconds: null }
}

function parseElstDuration(buf, mvhdTimescale) {
  if (!mvhdTimescale || mvhdTimescale <= 0 || buf.length < 8) return null
  const version = buf[0]
  const entryCount = Math.min(buf.readUInt32BE(4), 1024)
  if (entryCount === 0) return null
  let offset = 8
  let totalTicks = 0
  for (let i = 0; i < entryCount; i += 1) {
    if (version === 0) {
      if (offset + 12 > buf.length) break
      const segDuration = buf.readUInt32BE(offset)
      const mediaTime = buf.readInt32BE(offset + 4)
      if (mediaTime >= 0 && segDuration > 0 && segDuration !== UINT32_MAX) {
        totalTicks += segDuration
      }
      offset += 12
    } else if (version === 1) {
      if (offset + 20 > buf.length) break
      const segDuration = buf.readBigUInt64BE(offset)
      const mediaTime = buf.readBigInt64BE(offset + 8)
      if (mediaTime >= 0n && segDuration > 0n && segDuration !== UINT64_MAX) {
        totalTicks += Number(segDuration)
      }
      offset += 20
    } else {
      break
    }
  }
  return totalTicks > 0 ? totalTicks / mvhdTimescale : null
}

async function parseSidxDuration(fh, contentStart, boxEnd) {
  const buf = await readRange(fh, contentStart, Math.min(16384, boxEnd - contentStart))
  if (buf.length < 24) return null
  const version = buf[0]
  const timescale = buf.readUInt32BE(8)
  if (!timescale || timescale <= 0) return null
  const afterTiming = version === 0 ? 20 : 28
  if (afterTiming + 4 > buf.length) return null
  const refCount = buf.readUInt16BE(afterTiming + 2)
  let offset = afterTiming + 4
  let totalTicks = 0
  for (let i = 0; i < refCount && offset + 12 <= buf.length; i += 1) {
    const subsegmentDuration = buf.readUInt32BE(offset + 4)
    totalTicks += subsegmentDuration
    offset += 12
  }
  return totalTicks > 0 ? totalTicks / timescale : null
}

async function walkMoovBox(fh, moovStart, moovEnd) {
  let mvhdTimescale = 0
  let mvhdSeconds = null
  let mehdSeconds = null
  let maxTrackSeconds = 0
  const trackTimescales = new Map()
  const trexDefaults = new Map()
  const deferredMehd = []

  let pos = moovStart
  for (let steps = 0; steps < 512 && pos + 8 <= moovEnd; steps += 1) {
    const child = await readBoxHeader(fh, pos, moovEnd)
    if (!child) break

    if (child.type === 'mvhd') {
      const buf = await readRange(fh, child.contentStart, Math.min(64, child.boxEnd - child.contentStart))
      const parsed = parseMvhdBox(buf)
      if (parsed.timescale > 0) mvhdTimescale = parsed.timescale
      if (parsed.seconds !== null) mvhdSeconds = parsed.seconds
    } else if (child.type === 'mvex') {
      let mvexPos = child.contentStart
      for (let mStep = 0; mStep < 64 && mvexPos + 8 <= child.boxEnd; mStep += 1) {
        const sub = await readBoxHeader(fh, mvexPos, child.boxEnd)
        if (!sub) break
        if (sub.type === 'mehd') {
          const buf = await readRange(fh, sub.contentStart, Math.min(32, sub.boxEnd - sub.contentStart))
          deferredMehd.push(buf)
        } else if (sub.type === 'trex') {
          const buf = await readRange(fh, sub.contentStart, Math.min(32, sub.boxEnd - sub.contentStart))
          const trex = parseTrexBox(buf)
          if (trex && trex.defaultSampleDuration > 0) {
            trexDefaults.set(trex.trackId, trex.defaultSampleDuration)
          }
        }
        mvexPos = sub.boxEnd
      }
    } else if (child.type === 'trak') {
      let trackId = null
      let tkhdSeconds = null
      let elstBuf = null
      let mdhdInfo = { timescale: 0, seconds: null }

      let trakPos = child.contentStart
      for (let tStep = 0; tStep < 64 && trakPos + 8 <= child.boxEnd; tStep += 1) {
        const sub = await readBoxHeader(fh, trakPos, child.boxEnd)
        if (!sub) break
        if (sub.type === 'tkhd') {
          const buf = await readRange(fh, sub.contentStart, Math.min(96, sub.boxEnd - sub.contentStart))
          const parsed = parseTkhdBox(buf, mvhdTimescale)
          trackId = parsed.trackId
          tkhdSeconds = parsed.seconds
        } else if (sub.type === 'edts') {
          let edtsPos = sub.contentStart
          for (let eStep = 0; eStep < 16 && edtsPos + 8 <= sub.boxEnd; eStep += 1) {
            const edSub = await readBoxHeader(fh, edtsPos, sub.boxEnd)
            if (!edSub) break
            if (edSub.type === 'elst') {
              elstBuf = await readRange(fh, edSub.contentStart, Math.min(8192, edSub.boxEnd - edSub.contentStart))
            }
            edtsPos = edSub.boxEnd
          }
        } else if (sub.type === 'mdia') {
          let mdiaPos = sub.contentStart
          for (let mStep = 0; mStep < 32 && mdiaPos + 8 <= sub.boxEnd; mStep += 1) {
            const mdSub = await readBoxHeader(fh, mdiaPos, sub.boxEnd)
            if (!mdSub) break
            if (mdSub.type === 'mdhd') {
              const buf = await readRange(fh, mdSub.contentStart, Math.min(64, mdSub.boxEnd - mdSub.contentStart))
              mdhdInfo = parseMdhdBox(buf)
              break
            }
            mdiaPos = mdSub.boxEnd
          }
        }
        trakPos = sub.boxEnd
      }

      if (trackId !== null && mdhdInfo.timescale > 0) {
        trackTimescales.set(trackId, mdhdInfo.timescale)
      }
      const elstSeconds = elstBuf ? parseElstDuration(elstBuf, mvhdTimescale) : null
      for (const candidate of [tkhdSeconds, mdhdInfo.seconds, elstSeconds]) {
        if (candidate !== null && Number.isFinite(candidate) && candidate > maxTrackSeconds) {
          maxTrackSeconds = candidate
        }
      }
    }

    pos = child.boxEnd
  }

  for (const buf of deferredMehd) {
    const parsed = parseMehdBox(buf, mvhdTimescale)
    if (parsed !== null && Number.isFinite(parsed) && parsed > 0) {
      mehdSeconds = parsed
    }
  }

  return {
    mvhdTimescale,
    mvhdSeconds,
    mehdSeconds,
    maxTrackSeconds: maxTrackSeconds > 0 ? maxTrackSeconds : null,
    trackTimescales,
    trexDefaults,
  }
}

async function accumulateMoofTicks(fh, moofStart, moofEnd, trexDefaults, fragmentTicksByTrack) {
  let pos = moofStart
  for (let steps = 0; steps < 64 && pos + 8 <= moofEnd; steps += 1) {
    const child = await readBoxHeader(fh, pos, moofEnd)
    if (!child) break
    if (child.type === 'traf') {
      let trackId = null
      let defaultSampleDuration = 0
      const trunBoxes = []

      let tPos = child.contentStart
      for (let tStep = 0; tStep < 32 && tPos + 8 <= child.boxEnd; tStep += 1) {
        const sub = await readBoxHeader(fh, tPos, child.boxEnd)
        if (!sub) break
        if (sub.type === 'tfhd') {
          const buf = await readRange(fh, sub.contentStart, Math.min(36, sub.boxEnd - sub.contentStart))
          if (buf.length >= 8) {
            const flags = buf.readUInt32BE(0) & 0xffffff
            trackId = buf.readUInt32BE(4)
            let cursor = 8
            if (flags & 0x01) cursor += 8
            if (flags & 0x02) cursor += 4
            if (flags & 0x08 && cursor + 4 <= buf.length) {
              defaultSampleDuration = buf.readUInt32BE(cursor)
            }
          }
        } else if (sub.type === 'trun') {
          const buf = await readRange(fh, sub.contentStart, Math.min(65536, sub.boxEnd - sub.contentStart))
          trunBoxes.push(buf)
        }
        tPos = sub.boxEnd
      }

      if (trackId !== null && trunBoxes.length > 0) {
        const effectiveDefault = defaultSampleDuration || trexDefaults.get(trackId) || 0
        let ticks = 0
        for (const buf of trunBoxes) {
          if (buf.length < 8) continue
          const flags = buf.readUInt32BE(0) & 0xffffff
          const sampleCount = buf.readUInt32BE(4)
          if (flags & 0x0100) {
            let cursor = 8
            if (flags & 0x01) cursor += 4
            if (flags & 0x04) cursor += 4
            const hasSize = Boolean(flags & 0x0200)
            const hasFlags = Boolean(flags & 0x0400)
            const hasCts = Boolean(flags & 0x0800)
            const entryStride = 4 + (hasSize ? 4 : 0) + (hasFlags ? 4 : 0) + (hasCts ? 4 : 0)
            for (let i = 0; i < sampleCount && cursor + 4 <= buf.length; i += 1) {
              ticks += buf.readUInt32BE(cursor)
              cursor += entryStride
            }
          } else if (effectiveDefault > 0) {
            ticks += sampleCount * effectiveDefault
          }
        }
        if (ticks > 0) {
          fragmentTicksByTrack.set(trackId, (fragmentTicksByTrack.get(trackId) || 0) + ticks)
        }
      }
    }
    pos = child.boxEnd
  }
}

async function inspectMp4File(fh, fileSize) {
  let offset = 0
  let hasFtyp = false
  let hasMoov = false
  let hasMdat = false
  let hasMoof = false
  let moovInfo = null
  let sidxSeconds = 0
  const fragmentTicksByTrack = new Map()

  for (let steps = 0; steps < 4096 && offset + 8 <= fileSize; steps += 1) {
    const box = await readBoxHeader(fh, offset, fileSize)
    if (!box) break

    if (box.type === 'ftyp') {
      if (await isValidFtypBox(fh, box.contentStart, box.boxEnd)) {
        hasFtyp = true
      }
    } else if (box.type === 'moov') {
      hasMoov = true
      moovInfo = await walkMoovBox(fh, box.contentStart, box.boxEnd)
    } else if (box.type === 'mdat') {
      hasMdat = true
    } else if (box.type === 'sidx') {
      const part = await parseSidxDuration(fh, box.contentStart, box.boxEnd)
      if (part !== null && part > 0) sidxSeconds += part
    } else if (box.type === 'moof') {
      hasMoof = true
      const alreadyHasStaticDuration = Boolean(
        moovInfo?.mehdSeconds || moovInfo?.mvhdSeconds || moovInfo?.maxTrackSeconds || sidxSeconds > 0,
      )
      if (!alreadyHasStaticDuration) {
        await accumulateMoofTicks(
          fh,
          box.contentStart,
          box.boxEnd,
          moovInfo?.trexDefaults ?? new Map(),
          fragmentTicksByTrack,
        )
      }
    }

    offset = box.boxEnd
  }

  if (!hasFtyp) {
    throw new AppError('The uploaded file is not a valid MP4 video container', 415)
  }
  if (!hasMoov && !hasMoof) {
    throw new AppError('The uploaded MP4 video is corrupted or missing container headers', 415)
  }
  if (!hasMdat && !hasMoof) {
    throw new AppError('The uploaded MP4 video contains no playable media stream', 415)
  }

  let fragmentSeconds = 0
  for (const [trackId, ticks] of fragmentTicksByTrack.entries()) {
    const scale = moovInfo?.trackTimescales.get(trackId) || moovInfo?.mvhdTimescale || 0
    if (scale > 0 && ticks > 0) {
      fragmentSeconds = Math.max(fragmentSeconds, ticks / scale)
    }
  }

  const candidates = [
    moovInfo?.mehdSeconds,
    moovInfo?.mvhdSeconds,
    sidxSeconds > 0 ? sidxSeconds : null,
    fragmentSeconds > 0 ? fragmentSeconds : null,
    moovInfo?.maxTrackSeconds,
  ]

  const durationSeconds =
    candidates.find((val) => typeof val === 'number' && Number.isFinite(val) && val > 0) ?? null

  return {
    mimeType: 'video/mp4',
    durationSeconds,
    needsProviderMetadataCheck: durationSeconds === null,
  }
}

function readEbmlVint(buf, offset, isId = false) {
  if (offset >= buf.length) return null
  const first = buf[offset]
  if (first === 0) return null
  let length = 1
  let mask = 0x80
  while (length <= 8 && (first & mask) === 0) {
    length += 1
    mask >>= 1
  }
  if (length > 8 || offset + length > buf.length) return null
  let value = isId ? first : first & ~mask
  for (let i = 1; i < length; i += 1) {
    value = value * 256 + buf[offset + i]
  }
  return { value, length, hexId: isId ? buf.subarray(offset, offset + length).toString('hex') : null }
}

function readEbmlUint(buf) {
  let value = 0
  for (const byte of buf) value = value * 256 + byte
  return value
}

async function inspectWebmFile(fh, fileSize) {
  const head = await readRange(fh, 0, Math.min(262144, fileSize))
  if (head.length < 16 || head[0] !== 0x1a || head[1] !== 0x45 || head[2] !== 0xdf || head[3] !== 0xa3) {
    throw new AppError('The uploaded file is not a valid WebM video', 415)
  }
  const ebmlHeader = readEbmlVint(head, 0, true)
  const ebmlSize = ebmlHeader ? readEbmlVint(head, ebmlHeader.length) : null
  if (!ebmlSize) throw new AppError('The uploaded WebM video header is malformed', 415)
  const ebmlEnd = ebmlHeader.length + ebmlSize.length + ebmlSize.value
  const docTypeIdx = head.subarray(0, Math.min(head.length, ebmlEnd)).indexOf('webm')
  if (docTypeIdx === -1) {
    throw new AppError('The uploaded Matroska/WebM file does not declare webm DocType', 415)
  }

  let offset = ebmlEnd
  const segId = readEbmlVint(head, offset, true)
  const segSize = segId ? readEbmlVint(head, offset + segId.length) : null
  if (!segId || segId.hexId !== '18538067' || !segSize) {
    throw new AppError('The uploaded WebM video is missing Segment metadata', 415)
  }
  offset += segId.length + segSize.length

  let timestampScale = 1_000_000
  let rawDuration = null
  while (offset < head.length) {
    const id = readEbmlVint(head, offset, true)
    if (!id) break
    const size = readEbmlVint(head, offset + id.length)
    if (!size) break
    const bodyStart = offset + id.length + size.length
    const bodyEnd = Math.min(head.length, bodyStart + size.value)

    if (id.hexId === '1549a966') {
      let infoOffset = bodyStart
      while (infoOffset < bodyEnd) {
        const subId = readEbmlVint(head, infoOffset, true)
        const subSize = subId ? readEbmlVint(head, infoOffset + subId.length) : null
        if (!subId || !subSize) break
        const valStart = infoOffset + subId.length + subSize.length
        const valEnd = valStart + subSize.value
        if (valEnd > bodyEnd) break
        if (subId.hexId === '2ad7b1') {
          timestampScale = readEbmlUint(head.subarray(valStart, valEnd)) || 1_000_000
        } else if (subId.hexId === '4489') {
          if (subSize.value === 4) rawDuration = head.readFloatBE(valStart)
          else if (subSize.value === 8) rawDuration = head.readDoubleBE(valStart)
        }
        infoOffset = valEnd
      }
      break
    }
    offset = bodyStart + size.value
  }

  const durationSeconds =
    rawDuration !== null && Number.isFinite(rawDuration) && rawDuration > 0
      ? (rawDuration * timestampScale) / 1e9
      : null
  return {
    mimeType: 'video/webm',
    durationSeconds,
    needsProviderMetadataCheck: durationSeconds === null,
  }
}

export async function inspectPostVideoFile(filePath, declaredMime) {
  const stat = await fs.stat(filePath)
  const fh = await fs.open(filePath, 'r')
  try {
    const result =
      declaredMime === 'video/mp4'
        ? await inspectMp4File(fh, stat.size)
        : declaredMime === 'video/webm'
          ? await inspectWebmFile(fh, stat.size)
          : null
    if (!result) throw new AppError('Only MP4 and WebM videos are supported', 415)
    if (result.durationSeconds !== null && result.durationSeconds > mediaLimits.videoMaxDurationSeconds) {
      throw new AppError(
        `Videos must be ${mediaLimits.videoMaxDurationSeconds} seconds or shorter`,
        400,
      )
    }
    return result
  } finally {
    await fh.close()
  }
}
