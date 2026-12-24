import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { bindViewOnce, viewOnceIdOf } from '../../lib/Utils/view-once-socket.js'

const CHAT = '120363000000000000@g.us'
const fakeDownload = bytes => async () => (async function* () { yield Buffer.from(bytes) })()
const voImage = (id, extra = {}) => ({
  key: { remoteJid: CHAT, id, participant: '6281@s.whatsapp.net', ...extra },
  message: { viewOnceMessageV2: { message: { imageMessage: { mediaKey: Buffer.alloc(32), directPath: '/x', url: 'https://x', mimetype: 'image/jpeg', caption: 'rahasia' } } } }
})
const make = (viewOnceCache = {}) => {
  const sock = { ev: new EventEmitter(), sent: [], sendMessage: async (jid, content, options) => (sock.sent.push({ jid, content, options }), { ok: true }) }
  bindViewOnce(sock, { viewOnceCache: { download: fakeDownload('PIXELS'), ...viewOnceCache } })
  return sock
}
const upsert = (sock, ...messages) => sock.ev.emit('messages.upsert', { messages, type: 'notify' })

test('off by default: no capture, and the methods only explain what to enable', async () => {
  const sock = { ev: new EventEmitter() }
  assert.equal(bindViewOnce(sock, {}), undefined)
  assert.equal(sock.viewOnce, undefined)
  assert.equal(sock.ev.listenerCount('messages.upsert'), 0)
  await assert.rejects(() => sock.readViewOnce('X'), /viewOnceCache: true/)
})

test('captures a view-once on arrival and readViewOnce returns it by id, even after the chat is unknown', async () => {
  const sock = make()
  upsert(sock, voImage('A1'))
  const r = await sock.readViewOnce({ quoted: { id: 'A1' } })
  assert.equal(r.mediaType, 'image')
  assert.equal(r.buffer.toString(), 'PIXELS')
  assert.equal(r.caption, 'rahasia')
  assert.equal((await sock.readViewOnce('A1')).buffer.toString(), 'PIXELS')
})

test('ignores normal messages and your own messages', async () => {
  const sock = make()
  upsert(sock, { key: { remoteJid: CHAT, id: 'N1' }, message: { conversation: 'hai' } }, voImage('M1', { fromMe: true }))
  await assert.rejects(() => sock.readViewOnce('N1'), /not captured/)
  await assert.rejects(() => sock.readViewOnce('M1'), /not captured/)
})

test('a placeholder-only view-once gives a clear error and calls onStub', async () => {
  let stubbed
  const sock = make({ onStub: m => (stubbed = m.key.id) })
  upsert(sock, { key: { remoteJid: CHAT, id: 'S1', isViewOnce: true }, message: undefined })
  await assert.rejects(() => sock.readViewOnce('S1'), e => e.output?.statusCode === 424 && /did not deliver/.test(e.message))
  assert.equal(stubbed, 'S1')
})

test('a failed download is reported, not thrown into the event loop', async () => {
  const sock = make({ download: async () => { throw new Error('410 gone') } })
  upsert(sock, voImage('F1'))
  await assert.rejects(() => sock.readViewOnce('F1'), /could not be saved: 410 gone/)
})

test('readViewOnce waits for a download that is still running', async () => {
  let release
  const gate = new Promise(r => (release = r))
  const sock = make({ download: async () => { await gate; return (async function* () { yield Buffer.from('LATE') })() } })
  upsert(sock, voImage('W1'))
  const reading = sock.readViewOnce('W1')
  release()
  assert.equal((await reading).buffer.toString(), 'LATE')
})

test('sendRvo sends the saved media with the right shape and passes options on', async () => {
  const sock = make()
  upsert(sock, voImage('P1'))
  const quoted = { key: { id: 'Q' } }
  await sock.sendRvo('628@s.whatsapp.net', { id: 'REPLYID', quoted: { id: 'P1' } }, { quoted })
  const sent = sock.sent[0]
  assert.equal(sent.jid, '628@s.whatsapp.net')
  assert.equal(sent.content.image.toString(), 'PIXELS')
  assert.equal(sent.content.caption, 'rahasia')
  assert.equal(sent.options.quoted, quoted)
})

test('audio keeps ptt and text view-once is sent as text', async () => {
  const sock = make()
  upsert(sock,
    { key: { remoteJid: CHAT, id: 'V1' }, message: { viewOnceMessageV2: { message: { audioMessage: { mediaKey: Buffer.alloc(32), directPath: '/a', url: 'https://a', mimetype: 'audio/ogg; codecs=opus', ptt: true } } } } },
    { key: { remoteJid: CHAT, id: 'T1' }, message: { viewOnceMessageV2Extension: { message: { extendedTextMessage: { text: 'teks rahasia', viewOnce: true } } } } })
  await sock.sendRvo(CHAT, 'V1')
  await sock.sendRvo(CHAT, 'T1')
  assert.equal(sock.sent[0].content.ptt, true)
  assert.equal(sock.sent[1].content.text, 'teks rahasia')
})

test('viewOnceIdOf understands the usual reply shapes', () => {
  assert.equal(viewOnceIdOf('X'), 'X')
  assert.equal(viewOnceIdOf({ id: 'X' }), 'X')
  assert.equal(viewOnceIdOf({ key: { id: 'X' } }), 'X')
  assert.equal(viewOnceIdOf({ msg: { contextInfo: { stanzaId: 'X' } } }), 'X')
  assert.equal(viewOnceIdOf({ quoted: { key: { id: 'X' } } }), 'X')
  assert.equal(viewOnceIdOf(null), null)
  // a reply message has its own id AND the id it quotes: the quoted one wins
  assert.equal(viewOnceIdOf({ id: 'REPLY', key: { id: 'REPLY' }, quoted: { id: 'ORIG' } }), 'ORIG')
  assert.equal(viewOnceIdOf({ key: { id: 'REPLY' }, message: { extendedTextMessage: { contextInfo: { stanzaId: 'ORIG' } } } }), 'ORIG')
})

// ---- placeholder resend (the server sent an empty view-once placeholder; ask the phone again) ----
const stubMsg = (id) => ({ key: { remoteJid: CHAT, id, participant: '6281@s.whatsapp.net', isViewOnce: true }, message: undefined, messageTimestamp: 1 })
const withResend = (opts = {}) => {
  const sock = make(opts)
  sock.asked = []
  sock.requestPlaceholderResend = async (key, data) => { sock.asked.push({ key, data }); return 'REQ1' }
  // bind again so the socket sees requestPlaceholderResend (it is read at bind time)
  const s2 = { ev: new EventEmitter(), sent: [], asked: sock.asked, requestPlaceholderResend: sock.requestPlaceholderResend, sendMessage: async (j, c, o) => (s2.sent.push({ j, c, o }), {}) }
  bindViewOnce(s2, { viewOnceCache: { download: fakeDownload('FROMPHONE'), resendTimeoutMs: 400, ...opts } })
  return s2
}
const plainImage = (id, requestId) => ({ messages: [{ key: { remoteJid: CHAT, id, participant: '6281@s.whatsapp.net' }, message: { imageMessage: { mediaKey: Buffer.alloc(32), directPath: '/x', url: 'https://x', mimetype: 'image/jpeg' } } }], type: 'notify', requestId })

test('an empty placeholder makes the socket ask the phone to resend, and the resent media is readable by the original id', async () => {
  const sock = withResend()
  upsert(sock, stubMsg('R1'))
  const reading = sock.readViewOnce('R1')                       // starts waiting for the resend
  await new Promise(r => setTimeout(r, 20))
  assert.equal(sock.asked.length, 1)
  assert.equal(sock.asked[0].key.id, 'R1')
  assert.equal(sock.asked[0].key.fromMe, false)
  sock.ev.emit('messages.upsert', plainImage('3EB0AAAA', 'REQ1')) // phone answers under a different id, no view-once wrapper
  const r = await reading
  assert.equal(r.buffer.toString(), 'FROMPHONE')
  assert.equal((await sock.readViewOnce('R1')).mediaType, 'image')
})

test('no answer from the phone: readViewOnce fails with a clear 424 after resendTimeoutMs', async () => {
  const sock = withResend()
  upsert(sock, stubMsg('R2'))
  await assert.rejects(() => sock.readViewOnce('R2'), e => e.output?.statusCode === 424 && /phone did not send the content again/.test(e.message))
})

test('placeholderResend: false never asks the phone', async () => {
  const sock = withResend({ placeholderResend: false })
  upsert(sock, stubMsg('R3'))
  await new Promise(r => setTimeout(r, 20))
  assert.equal(sock.asked.length, 0)
  await assert.rejects(() => sock.readViewOnce('R3'), /did not deliver/)
})

test('an answer for some other request id is not mistaken for the view-once', async () => {
  const sock = withResend()
  upsert(sock, stubMsg('R4'))
  await new Promise(r => setTimeout(r, 20))
  sock.ev.emit('messages.upsert', plainImage('3EB0BBBB', 'OTHER'))
  await assert.rejects(() => sock.readViewOnce('R4'), e => e.output?.statusCode === 424)
})

test('readViewOnce on an id that was never captured asks the phone for it (needs the chat) and returns what comes back', async () => {
  const sock = withResend()
  const reading = sock.readViewOnce({ id: 'OLD1', quoted: { id: 'OLD1', sender: '6281@s.whatsapp.net' }, chat: CHAT })
  await new Promise(r => setTimeout(r, 20))
  assert.equal(sock.asked.length, 1)
  assert.equal(sock.asked[0].key.id, 'OLD1')
  assert.equal(sock.asked[0].key.remoteJid, CHAT)
  assert.equal(sock.asked[0].key.participant, '6281@s.whatsapp.net')
  sock.ev.emit('messages.upsert', plainImage('OLD1', 'REQ1'))
  assert.equal((await reading).buffer.toString(), 'FROMPHONE')
})

test('without the chat nothing can be requested: plain not-captured error', async () => {
  const sock = withResend()
  await assert.rejects(() => sock.readViewOnce('OLD2'), /not captured/)
  assert.equal(sock.asked.length, 0)
})

test('onDebug traces the resend path: requested, answered, and timeout', async () => {
  const seen = []
  const sock = withResend({ onDebug: (event, data) => seen.push([event, data]) })
  upsert(sock, stubMsg('D1'))
  const reading = sock.readViewOnce('D1')
  await new Promise(r => setTimeout(r, 20))
  sock.ev.emit('messages.upsert', plainImage('3EB0DDDD', 'REQ1'))
  await reading
  const names = seen.map(([e]) => e)
  assert.deepEqual(names, ['resend-requested', 'resend-answer'])
  assert.equal(seen[0][1].requestId, 'REQ1')
  assert.equal(seen[1][1].hasContent, true)

  const seen2 = []
  const quiet = withResend({ onDebug: (event, data) => seen2.push(event) })
  upsert(quiet, stubMsg('D2'))
  await assert.rejects(() => quiet.readViewOnce('D2'), /phone did not send/)
  assert.deepEqual(seen2, ['resend-requested', 'resend-timeout'])
})
