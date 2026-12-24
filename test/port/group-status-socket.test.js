import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bindGroupStatus, findStatusSource, resolveStatusContent, upswgc } from '../../lib/Utils/group-status-socket.js'

const G1 = '120363000000000001@g.us'
const G2 = '120363000000000002@g.us'
const G3 = '120363000000000003@g.us'
// a minimal ogg/opus header so the bytes count as a voice note already (no ffmpeg needed)
const OPUS = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(28), Buffer.from('OpusHead'), Buffer.alloc(40)])
const MP3 = Buffer.from('ID3-not-opus-bytes-at-all-just-some-padding-text')

const makeSock = (failFor = []) => {
  const sock = {
    sent: [],
    sendMessage: async (jid, content, options) => {
      if (failFor.includes(jid)) throw new Error('not-authorized')
      sock.sent.push({ jid, content, options })
      return { key: { id: 'X' } }
    },
    groupFetchAllParticipating: async () => ({ [G1]: {}, [G2]: {}, [G3]: {} })
  }
  return bindGroupStatus(sock)
}
const imageMsg = { key: { remoteJid: G1, id: 'M1' }, message: { imageMessage: { caption: 'cap', mediaKey: Buffer.alloc(32) } } }

test('bindGroupStatus adds upswgc and leaves existing members alone', async () => {
  const sock = makeSock()
  assert.equal(typeof sock.upswgc, 'function')
  const own = async () => 'mine'
  const other = bindGroupStatus({ sendGroupStatus: own })
  assert.equal(other.sendGroupStatus, own)
  await sock.upswgc(G1, 'langsung teks')
  assert.equal(sock.sent[0].content.text, 'langsung teks')
})

test('text goes out as a group status with the style options', async () => {
  const sock = makeSock()
  const r = await sock.upswgc(G1, { text: 'halo' }, { style: { backgroundColor: '#7C3AED' } })
  assert.deepEqual([r.total, r.sent, r.failed], [1, 1, 0])
  assert.deepEqual(sock.sent[0].content, { text: 'halo', groupStatus: true })
  assert.equal(sock.sent[0].options.backgroundColor, '#7C3AED')
})

test("'all' posts to every group, one result each, a failure does not stop the rest", async () => {
  const sock = makeSock([G2])
  const progress = []
  const r = await sock.upswgc('all', { text: 'x' }, { delayMs: 0, onProgress: p => progress.push([p.jid, p.ok]) })
  assert.deepEqual([r.total, r.sent, r.failed], [3, 2, 1])
  assert.equal(r.results.find(x => x.jid === G2).error, 'not-authorized')
  assert.deepEqual(progress, [[G1, true], [G2, false], [G3, true]])
  const skip = await sock.upswgc('all', { text: 'x' }, { delayMs: 0, exclude: [G1] })
  assert.equal(skip.total, 2)
})

test('rejects non-group targets and empty content', async () => {
  const sock = makeSock()
  await assert.rejects(() => sock.upswgc('628@s.whatsapp.net', { text: 'x' }), /not a group jid/)
  await assert.rejects(() => sock.upswgc(G1, {}), /nothing to post/)
  await assert.rejects(() => sock.upswgc([], { text: 'x' }), /no group/)
  assert.equal(sock.sent.length, 0)
})

test('audio is always a voice note: opus kept, flags set, caption dropped', async () => {
  const sock = makeSock()
  await sock.upswgc(G1, { audio: OPUS, caption: 'x' })
  const sent = sock.sent[0].content
  assert.equal(sent.ptt, true)
  assert.equal(sent.mimetype, 'audio/ogg; codecs=opus')
  assert.equal(sent.groupStatus, true)
  assert.equal(sent.caption, undefined)
  assert.ok(Buffer.isBuffer(sent.audio))
})

test('from: m takes the media of the replied message and downloads it', async () => {
  const sock = makeSock()
  const reply = { chat: G1, key: { remoteJid: G1, id: 'R1' }, message: { extendedTextMessage: { text: '.swgc' } }, quoted: { id: 'Q1', message: { audioMessage: { mediaKey: Buffer.alloc(32), ptt: false } } } }
  const asked = []
  const r = await sock.upswgc(G1, { from: reply }, { download: async src => (asked.push(src), OPUS) })
  assert.equal(r.sent, 1)
  assert.equal(asked[0].key.id, 'Q1')
  assert.equal(sock.sent[0].content.ptt, true)
  assert.ok(sock.sent[0].content.audio.equals(OPUS))
})

test('from: m with an image keeps the caption, own media wins over the quote, text overrides the caption', async () => {
  const sock = makeSock()
  const PNG = Buffer.from('png-bytes')
  await sock.upswgc(G1, { from: imageMsg }, { download: async () => PNG })
  assert.deepEqual([sock.sent[0].content.caption, sock.sent[0].content.image.equals(PNG)], ['cap', true])
  await sock.upswgc(G1, { from: imageMsg, text: 'baru' }, { download: async () => PNG })
  assert.equal(sock.sent[1].content.caption, 'baru')
  assert.equal(sock.sent[1].content.text, undefined)
  const both = { ...imageMsg, quoted: { id: 'Q', message: { videoMessage: {} } } }
  assert.equal(findStatusSource(both).key.id, 'M1')
})

test('from the contextInfo quote when the handler gives no m.quoted', () => {
  const m = { chat: G1, key: { remoteJid: G1, id: 'R' }, msg: { contextInfo: { stanzaId: 'Q2', participant: '6281@s.whatsapp.net', quotedMessage: { videoMessage: { caption: 'v' } } } }, message: { extendedTextMessage: { text: '.swgc' } } }
  const src = findStatusSource(m)
  assert.equal(src.key.id, 'Q2')
  assert.ok(src.message.videoMessage)
})

test('from: m without any media and without text says so', async () => {
  const sock = makeSock()
  await assert.rejects(() => sock.upswgc(G1, { from: { key: {}, message: { conversation: 'hi' } } }), /no media found/)
  const ok = await resolveStatusContent(sock, { from: { key: {}, message: { conversation: 'hi' } }, text: 'cuma teks' })
  assert.equal(ok.text, 'cuma teks')
})

test('a failed download is reported, nothing is sent', async () => {
  const sock = makeSock()
  await assert.rejects(() => upswgc(sock, G1, { from: imageMsg }, { download: async () => Buffer.alloc(0) }), /could not download/)
  assert.equal(sock.sent.length, 0)
})

test('the real socket has upswgc without any config', async () => {
  const { makeHarness } = await import('./helpers/net.js')
  const h = await makeHarness({})
  try {
    assert.equal(typeof h.sock.upswgc, 'function')
    assert.equal(typeof h.sock.sendGroupStatus, 'function')
    assert.notEqual(h.sock.sendGroupStatus, h.sock.upswgc)
  } finally { await h.close() }
})
