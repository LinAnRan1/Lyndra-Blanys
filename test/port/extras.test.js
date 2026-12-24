// Lyndrā-Blanys: media info (view-once), voice-note conversion and the extra USync protocols.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as L from '../../lib/index.js'

const key = Buffer.alloc(32, 7)
const img = { url: 'https://mmg.whatsapp.net/v/a', directPath: '/v/a', mediaKey: key, mimetype: 'image/jpeg', fileLength: 1234, fileSha256: Buffer.alloc(32, 1), fileEncSha256: Buffer.alloc(32, 2) }

test('getMediaInfo opens every view-once wrapper and returns url + mediaKey', () => {
  for (const wrapper of ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension']) {
    const info = L.getMediaInfo({ key: { id: 'A' }, message: { [wrapper]: { message: { imageMessage: { ...img, viewOnce: true } } } } })
    assert.equal(info.type, 'imageMessage')
    assert.equal(info.viewOnce, true)
    assert.deepEqual(info.wrappers, [wrapper])
    assert.equal(info.url, img.url)
    assert.equal(info.mediaKeyBase64, key.toString('base64'))
    assert.equal(info.hasKey, true)
    assert.equal(info.fileLength, 1234)
  }
})

test('getMediaInfo: plain media, ephemeral + view-once nesting, no media, missing key', () => {
  assert.equal(L.getMediaInfo({ imageMessage: img }).viewOnce, false)
  const nested = L.getMediaInfo({ message: { ephemeralMessage: { message: { viewOnceMessageV2: { message: { videoMessage: { ...img, mimetype: 'video/mp4' } } } } } } })
  assert.equal(nested.type, 'videoMessage'); assert.deepEqual(nested.wrappers, ['ephemeralMessage', 'viewOnceMessageV2']); assert.equal(nested.viewOnce, true)
  assert.equal(L.getMediaInfo({ conversation: 'hi' }), null)
  assert.equal(L.getMediaInfo(null), null)
  const stripped = L.getMediaInfo({ viewOnceMessageV2: { message: { imageMessage: { mimetype: 'image/jpeg', viewOnce: true } } } })
  assert.equal(stripped.hasKey, false); assert.equal(stripped.mediaKey, undefined)
})

test('getMediaInfo reads the quoted message and downloadMediaMessage agrees on the same wrapper', async () => {
  const msg = { message: { extendedTextMessage: { text: 'crm', contextInfo: { quotedMessage: { viewOnceMessageV2: { message: { audioMessage: { ...img, mimetype: 'audio/ogg', ptt: true, viewOnce: true } } } } } } } }
  const q = L.getMediaInfo(msg, { quoted: true })
  assert.equal(q.type, 'audioMessage'); assert.equal(q.ptt, true); assert.equal(q.viewOnce, true); assert.equal(q.hasKey, true)
  assert.equal(L.getMediaInfo(msg), null, 'the reply itself carries no media')
  const wrapped = { key: { id: 'B' }, message: { viewOnceMessageV2: { message: { imageMessage: img } } } }
  await assert.rejects(() => L.downloadMediaMessage(wrapped, 'buffer', {}), e => !/not a media message|No message present/.test(e.message), 'download unwraps view-once and only fails at the network')
})

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0
test('ptt audio that is not opus is converted to a real Ogg/Opus voice note', { skip: !hasFfmpeg && 'ffmpeg missing' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lb-vn-'))
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:a', 'libmp3lame', join(dir, 't.mp3')])
  const mp3 = readFileSync(join(dir, 't.mp3'))
  assert.equal(L.isOggOpus(mp3), false)
  const out = await L.ensureVoiceNoteMedia(mp3)
  assert.equal(L.isOggOpus(out), true)
  assert.equal(await L.ensureVoiceNoteMedia(out), out, 'already opus is returned untouched')

  const uploaded = []
  const m = await L.generateWAMessageContent({ audio: mp3, ptt: true, mimetype: 'audio/mpeg' }, {
    upload: async (path) => { uploaded.push(readFileSync(path).length); return { mediaUrl: 'https://mmg.whatsapp.net/v/x', directPath: '/v/x' } },
    getUrlInfo: undefined, logger: undefined, options: {}
  })
  assert.equal(m.audioMessage.mimetype, 'audio/ogg; codecs=opus')
  assert.equal(m.audioMessage.ptt, true)
  assert.ok(m.audioMessage.seconds >= 1 && m.audioMessage.seconds <= 3, `duration ${m.audioMessage.seconds}`)
  assert.ok(m.audioMessage.waveform?.length > 0, 'waveform is generated from the converted audio')

  const raw = await L.generateWAMessageContent({ audio: mp3, ptt: true, mimetype: 'audio/mpeg', convertVoiceNote: false }, { upload: async () => ({ mediaUrl: 'u', directPath: '/p' }), options: {} })
  assert.equal(raw.audioMessage.mimetype, 'audio/mpeg', 'convertVoiceNote: false sends the bytes as they are')
})

test('without ffmpeg the original audio goes out unchanged instead of failing', async () => {
  const out = await L.ensureVoiceNoteMedia(Buffer.from('not audio at all, just bytes'), { ffmpegPath: '/nonexistent/ffmpeg' })
  assert.equal(out.toString(), 'not audio at all, just bytes')
})

test('USync business, picture, feature, text status and sidelist protocols', () => {
  const q = new L.USyncQuery().withBusinessProtocol().withPictureProtocol('preview').withFeatureProtocol(['voip', 'encrypt']).withTextStatusProtocol().withSidelistProtocol()
  assert.deepEqual(q.protocols.map(p => p.name), ['business', 'picture', 'feature', 'text_status', 'sidelist'])
  assert.deepEqual(q.protocols[1].getQueryElement(), { tag: 'picture', attrs: { type: 'preview' } })
  assert.deepEqual(q.protocols[2].getQueryElement().content.map(c => c.tag), ['voip', 'encrypt'])
  assert.deepEqual(q.protocols[4].getQueryElement(), { tag: 'sidelist', attrs: { addressing_mode: 'lid' } })
  assert.deepEqual(new L.USyncBusinessProtocol().parser({ tag: 'business', attrs: { pn_jid: '1@s.whatsapp.net' }, content: [{ tag: 'verified_name', attrs: { verified_level: 'high' }, content: 'Toko' }, { tag: 'profile', attrs: { tag: 'abc' } }] }), { verifiedName: 'Toko', verifiedLevel: 'high', profileTag: 'abc', pnJid: '1@s.whatsapp.net' })
  assert.deepEqual(new L.USyncPictureProtocol().parser({ tag: 'picture', attrs: { id: '9', direct_path: '/p', hash: 'h' } }), { id: '9', directPath: '/p', hash: 'h' })
  assert.equal(new L.USyncPictureProtocol().parser({ tag: 'picture', attrs: {} }), undefined)
  assert.deepEqual(new L.USyncFeatureProtocol().parser({ tag: 'feature', attrs: {}, content: [{ tag: 'voip', attrs: { value: 'true' } }, { tag: 'encrypt', attrs: { value: 'false' } }] }), { voip: 'true', encrypt: 'false' })
  const ts = new L.USyncTextStatusProtocol().parser({ tag: 'text_status', attrs: { text: 'sibuk', last_update_time: '1000', ephemeral_duration_sec: '60' }, content: [{ tag: 'emoji', attrs: { content: '🔥' } }] })
  assert.equal(ts.text, 'sibuk'); assert.equal(ts.emoji, '🔥'); assert.equal(ts.expiresAt.getTime(), 1060000)
  const u = new L.USyncUser().withId('1@s.whatsapp.net').withPictureId(5).withBusinessProfileTag('t').withVerifiedNameSerial('s')
  assert.deepEqual(new L.USyncPictureProtocol().getUserElement(u), { tag: 'picture', attrs: { id: '5' } })
  assert.equal(new L.USyncBusinessProtocol().getUserElement(u).content.length, 2)
})
