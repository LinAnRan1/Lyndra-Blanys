import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prepareWAMessageMedia, generateThumbnail } from '../../lib/index.js'
import { probeVideo } from '../../lib/Utils/messages-media.js'

const dir = mkdtempSync(join(tmpdir(), 'vidmeta-'))
const make = (name, size, seconds) => {
  const file = join(dir, name)
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `testsrc=size=${size}:rate=10`, '-t', String(seconds), '-pix_fmt', 'yuv420p', '-y', file])
  return file
}
const upload = async () => ({ mediaUrl: 'https://mmg.example/v', directPath: '/v/abc' })
const quiet = { debug() {}, info() {}, warn() {}, error() {}, trace() {}, child() { return this } }

test('video: poster fits 480 px, size and duration come from ffprobe', async () => {
  const file = make('big.mp4', '1920x1080', 2)
  const r = await generateThumbnail(file, 'video', { logger: quiet })
  assert.deepEqual(r.originalImageDimensions, { width: 1920, height: 1080 })
  assert.ok(r.duration > 1.5 && r.duration < 2.5)
  const jpeg = Buffer.from(r.thumbnail, 'base64')
  assert.equal(jpeg[0], 0xff); assert.equal(jpeg[1], 0xd8)
  const poster = join(dir, 'poster.jpg'); writeFileSync(poster, jpeg)
  const dims = await probeVideo(poster)
  assert.deepEqual([dims.width, dims.height], [480, 270], 'the long edge is 480, aspect ratio kept')
})

test('video message gets width, height, seconds and a poster', async () => {
  const file = make('clip.mp4', '320x240', 3)
  const prepared = await prepareWAMessageMedia({ video: { url: file } }, { upload, logger: quiet })
  const v = prepared.videoMessage
  assert.equal(v.width, 320); assert.equal(v.height, 240)
  assert.equal(v.seconds, 3)
  assert.ok(v.jpegThumbnail?.length > 100)
})

test('a caller-supplied thumbnail is kept, the missing metadata is still filled', async () => {
  const file = make('clip2.mp4', '320x240', 2)
  const mine = Buffer.from([0xff, 0xd8, 0xff, 0xd9])
  const prepared = await prepareWAMessageMedia({ video: { url: file }, jpegThumbnail: mine }, { upload, logger: quiet })
  const v = prepared.videoMessage
  assert.deepEqual(Buffer.from(v.jpegThumbnail), mine)
  assert.equal(v.width, 320); assert.equal(v.seconds, 2)
})

test('values the caller gave are not overwritten', async () => {
  const file = make('clip3.mp4', '320x240', 2)
  const prepared = await prepareWAMessageMedia({ video: { url: file }, width: 100, height: 50, seconds: 9 }, { upload, logger: quiet })
  const v = prepared.videoMessage
  assert.deepEqual([v.width, v.height, v.seconds], [100, 50, 9])
})

test('a file ffprobe cannot read does not break the send', async () => {
  const file = join(dir, 'junk.mp4'); writeFileSync(file, Buffer.from('not a video at all'))
  const r = await generateThumbnail(file, 'video', { logger: quiet })
  assert.equal(r.originalImageDimensions, undefined)
  assert.equal(r.duration, undefined)
})

test('cleanup', () => rmSync(dir, { recursive: true, force: true }))
