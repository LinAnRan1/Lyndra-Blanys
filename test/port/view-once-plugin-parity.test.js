import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { bindViewOnce } from '../../lib/Utils/view-once-socket.js'
import { emitRawMessage } from '../../lib/Utils/raw-tap.js'

const CHAT = '120363000000000000@g.us'
const SHA = Buffer.from('0123456789abcdef0123456789abcdef')
const THUMB = Buffer.from('tiny-jpeg-preview')
const dl = bytes => async () => (async function* () { yield Buffer.from(bytes) })()
const media = (extra = {}) => ({ mediaKey: Buffer.alloc(32), directPath: '/x', url: 'https://x', mimetype: 'image/jpeg', fileSha256: SHA, jpegThumbnail: THUMB, ...extra })
const voImage = (id, extra = {}) => ({
  key: { remoteJid: CHAT, id, participant: '6281@s.whatsapp.net' },
  message: { viewOnceMessageV2: { message: { imageMessage: media(extra) } } }
})
const make = (viewOnceCache = {}, extra = {}) => {
  const sock = { ev: new EventEmitter(), sent: [], sendMessage: async (jid, content, options) => (sock.sent.push({ jid, content, options }), { ok: true }), ...extra }
  bindViewOnce(sock, { viewOnceCache: { download: dl('PIXELS'), ...viewOnceCache } })
  return sock
}
const upsert = (sock, ...messages) => sock.ev.emit('messages.upsert', { messages, type: 'notify' })
// what a reply carries: a stripped preview of the original (no url / key) that still has the hashes
const preview = (withSha = true, withThumb = true) => ({ imageMessage: { ...(withSha ? { fileSha256: SHA } : {}), ...(withThumb ? { jpegThumbnail: THUMB } : {}) } })

test('failed download falls back to the preview picture, and sendRvo says so', async () => {
  const sock = make({ download: async () => { throw new Error('410 gone') } })
  upsert(sock, voImage('T1'))
  const r = await sock.readViewOnce('T1')
  assert.equal(r.thumbnailOnly, true)
  assert.equal(r.buffer.toString(), THUMB.toString())
  await sock.sendRvo(CHAT, 'T1')
  assert.equal(sock.sent[0].content.image.toString(), THUMB.toString())
  assert.match(sock.sent[0].content.caption, /thumbnail only .*410 gone/)
})

test('thumbnailFallback: false keeps the error', async () => {
  const sock = make({ thumbnailFallback: false, download: async () => { throw new Error('410 gone') } })
  upsert(sock, voImage('T2'))
  await assert.rejects(() => sock.readViewOnce('T2'), /could not be saved: 410 gone/)
})

test('an expired media URL is refreshed once with updateMediaMessage and downloaded again', async () => {
  let calls = 0
  const download = async media => { calls++; if (media.directPath === '/old') throw new Error('expired'); return (async function* () { yield Buffer.from('FRESH') })() }
  let asked
  const sock = make({ download }, { updateMediaMessage: async m => { asked = m; return { ...m, message: { imageMessage: { ...m.message.imageMessage, directPath: '/new' } } } } })
  upsert(sock, { ...voImage('R1'), message: { viewOnceMessageV2: { message: { imageMessage: media({ directPath: '/old' }) } } } })
  const r = await sock.readViewOnce('R1')
  assert.equal(r.buffer.toString(), 'FRESH')
  assert.equal(calls, 2)
  assert.equal(asked.key.id, 'R1')
})

test('a reply with a quoted preview is matched by sha256, even with an unknown id', async () => {
  const sock = make()
  upsert(sock, voImage('H1'))
  const r = await sock.readViewOnce({ quoted: { id: 'WRONG-ID', message: preview(true, false) } }, CHAT)
  assert.equal(r.buffer.toString(), 'PIXELS')
  const noId = await sock.readViewOnce({ contextInfo: { quotedMessage: preview(true, false) } })
  assert.equal(noId.buffer.toString(), 'PIXELS')
})

test('falls back to the thumbnail hash when the preview has no sha256', async () => {
  const sock = make()
  upsert(sock, voImage('H2'))
  const r = await sock.readViewOnce({ contextInfo: { quotedMessage: preview(false, true) } })
  assert.equal(r.buffer.toString(), 'PIXELS')
})

test('a preview that matches nothing is still "not captured"', async () => {
  const sock = make()
  upsert(sock, voImage('H3'))
  const other = { imageMessage: { fileSha256: Buffer.from('someone-else-entirely-00000000000'), jpegThumbnail: Buffer.from('other') } }
  await assert.rejects(() => sock.readViewOnce({ contextInfo: { quotedMessage: other } }), /400|no message id|not captured/)
})

test('recentFallback is opt-in and only matches the same kind in the same chat', async () => {
  const unknown = { imageMessage: { fileSha256: Buffer.from('nope-nope-nope-nope-nope-nope-no'), jpegThumbnail: Buffer.from('nope') } }
  const off = make()
  upsert(off, voImage('Q1'))
  await assert.rejects(() => off.readViewOnce({ quoted: { id: 'X', message: unknown } }, CHAT))
  const on = make({ recentFallback: true })
  upsert(on, voImage('Q1'))
  assert.equal((await on.readViewOnce({ quoted: { id: 'X', message: unknown } }, CHAT)).buffer.toString(), 'PIXELS')
  await assert.rejects(() => on.readViewOnce({ quoted: { id: 'X', message: unknown } }, '1203999@g.us'))
})

test('the decoder snapshot is enough when the upsert never delivers the message', async () => {
  const sock = make()
  emitRawMessage({ remoteJid: CHAT, id: 'D1', participant: '6281@s.whatsapp.net', fromMe: false }, { viewOnceMessageV2: { message: { imageMessage: media() } } })
  const r = await sock.readViewOnce('D1', CHAT)
  assert.equal(r.buffer.toString(), 'PIXELS')
})

test('round video notes (ptv) are captured as video and resent as ptv', async () => {
  const sock = make()
  upsert(sock, { key: { remoteJid: CHAT, id: 'P1' }, message: { viewOnceMessageV2: { message: { ptvMessage: media({ mimetype: 'video/mp4' }) } } } })
  const r = await sock.readViewOnce('P1')
  assert.equal(r.mediaType, 'video')
  assert.equal(r.ptv, true)
  await sock.sendRvo(CHAT, 'P1')
  assert.equal(sock.sent[0].content.ptv, true)
  assert.ok(sock.sent[0].content.video)
})

test('sock.rvo(m) sends back to the same chat quoting m; options.to sends elsewhere without quoting', async () => {
  const sock = make()
  upsert(sock, voImage('V1'))
  const reply = { chat: CHAT, key: { remoteJid: CHAT, id: 'REPLY' }, quoted: { id: 'V1' } }
  await sock.rvo(reply)
  assert.equal(sock.sent[0].jid, CHAT)
  assert.equal(sock.sent[0].options.quoted, reply)
  assert.equal(sock.sent[0].content.image.toString(), 'PIXELS')
  await sock.rvo(reply, { to: '6281@s.whatsapp.net' })
  assert.equal(sock.sent[1].jid, '6281@s.whatsapp.net')
  assert.equal(sock.sent[1].options.quoted, undefined)
  await assert.rejects(() => sock.rvo({ quoted: { id: 'V1' } }), /no chat/)
})

test('rvoInfo counts captures, stubs and resend answers', async () => {
  const sock = make({}, { requestPlaceholderResend: async () => 'REQ1' })
  upsert(sock, voImage('I1'))
  upsert(sock, { key: { remoteJid: CHAT, id: 'I2', isViewOnce: true }, message: undefined })
  await new Promise(r => setTimeout(r, 30))
  sock.ev.emit('messages.upsert', { messages: [voImage('I2x')], type: 'notify', requestId: 'REQ1' })
  await sock.readViewOnce('I2', CHAT)
  const info = sock.rvoInfo()
  assert.equal(info.enabled, true)
  assert.equal(info.stubs, 1)
  assert.equal(info.resendRequested, 1)
  assert.equal(info.resendAnswered, 1)
  assert.equal(info.captured, 2)
  assert.equal(info.cached, 2)
  assert.ok(info.lastStubAt && info.lastCapturedAt)
})

test('sock.sendrvo is the same function as sock.sendRvo', () => {
  const sock = make()
  assert.equal(sock.sendrvo, sock.sendRvo)
})
