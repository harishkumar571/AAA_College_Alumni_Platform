import fs from 'node:fs/promises'
import { mediaLimits } from '../config/mediaLimits.js'
import { AppError } from './AppError.js'

const JPEG_SOF_MARKERS = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])
const MP4_BRANDS = new Set(['isom', 'iso2', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'M4V ', 'qt  ', 'mmp4'])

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
  const buf = Buffer.alloc(length)
  const { bytesRead } = await fh.read(buf, 0, length, offset)
  return buf.subarray(0, bytesRead)
}

function parseMvhdDuration(moovBuf) {
  let offset = 0
  while (offset + 8 <= moovBuf.length) {
    let size = moovBuf.readUInt32BE(offset)
    const type = moovBuf.toString('ascii', offset + 4, offset + 8)
    let headerSize = 8
    if (size === 1 && offset + 16 <= moovBuf.length) {
      size = Number(moovBuf.readBigUInt64BE(offset + 8))
      headerSize = 16
    }
    if (size < headerSize || offset + size > moovBuf.length) break
    if (type === 'mvhd') {
      const version = moovBuf[offset + headerSize]
      if (version === 0 && offset + headerSize + 20 <= moovBuf.length) {
        const timescale = moovBuf.readUInt32BE(offset + headerSize + 12)
        const duration = moovBuf.readUInt32BE(offset + headerSize + 16)
        return timescale > 0 ? duration / timescale : null
      }
      if (version === 1 && offset + headerSize + 32 <= moovBuf.length) {
        const timescale = moovBuf.readUInt32BE(offset + headerSize + 20)
        const duration = Number(moovBuf.readBigUInt64BE(offset + headerSize + 24))
        return timescale > 0 ? duration / timescale : null
      }
    }
    offset += size
  }
  return null
}

async function inspectMp4File(fh, fileSize) {
  let offset = 0
  let hasFtyp = false
  let durationSeconds = null

  for (let steps = 0; steps < 64 && offset + 8 <= fileSize; steps += 1) {
    const header = await readRange(fh, offset, 16)
    if (header.length < 8) break
    let boxSize = header.readUInt32BE(0)
    const boxType = header.toString('ascii', 4, 8)
    let headerSize = 8
    if (boxSize === 1 && header.length === 16) {
      boxSize = Number(header.readBigUInt64BE(8))
      headerSize = 16
    } else if (boxSize === 0) {
      boxSize = fileSize - offset
    }
    if (!Number.isFinite(boxSize) || boxSize < headerSize || offset + boxSize > fileSize) break

    if (boxType === 'ftyp') {
      const ftypBody = await readRange(fh, offset + headerSize, Math.min(64, boxSize - headerSize))
      const majorBrand = ftypBody.subarray(0, 4).toString('ascii')
      if (MP4_BRANDS.has(majorBrand) || ftypBody.includes('mp4') || ftypBody.includes('isom')) {
        hasFtyp = true
      }
    } else if (boxType === 'moov') {
      if (boxSize > 4 * 1024 * 1024) {
        throw new AppError('Video metadata header exceeds allowed bounds', 400)
      }
      const moovBody = await readRange(fh, offset + headerSize, boxSize - headerSize)
      durationSeconds = parseMvhdDuration(moovBody)
      if (hasFtyp && durationSeconds !== null) break
    }
    offset += boxSize
  }

  if (!hasFtyp || durationSeconds === null || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new AppError('The uploaded MP4 video is invalid or missing duration metadata', 415)
  }
  return { mimeType: 'video/mp4', durationSeconds }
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

  if (rawDuration === null || !Number.isFinite(rawDuration) || rawDuration <= 0) {
    throw new AppError('The uploaded WebM video is invalid or missing duration metadata', 415)
  }
  const durationSeconds = (rawDuration * timestampScale) / 1e9
  return { mimeType: 'video/webm', durationSeconds }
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
    if (result.durationSeconds > mediaLimits.videoMaxDurationSeconds) {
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
