import assert from 'node:assert/strict'
import test from 'node:test'
import { detectImageType } from '../src/utils/imageSignature.js'

test('detects supported image signatures', () => {
  assert.equal(detectImageType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'image/png')
  assert.equal(detectImageType(Buffer.from([0xff, 0xd8, 0xff, 0x00])), 'image/jpeg')
  assert.equal(detectImageType(Buffer.from('GIF89a-image')), 'image/gif')
  assert.equal(detectImageType(Buffer.from('RIFF0000WEBP')), 'image/webp')
})

test('rejects empty and unrecognized file content', () => {
  assert.equal(detectImageType(Buffer.alloc(0)), null)
  assert.equal(detectImageType(Buffer.from('<svg></svg>')), null)
})
