import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { bindStatus, createAutoStatusHandler, isStatusMessage, markStatusSeen, reactToStatus } from '../../lib/Utils/status-seen.js'
import { proto } from '../../lib/index.js'
import { makeHarness } from './helpers/net.js'

const PN = '6281234567890@s.whatsapp.net'
const LID = '226663140991110@lid'
const ME = '6285000000001@s.whatsapp.net'
const ME_LID = '999000000001@lid'
const status = (id, extra = {}) => ({ key: { remoteJid: 'status@broadcast', id, participant: PN, fromMe: false }, message: { imageMessage: {} }, messageTimestamp: Math.floor(Date.now() / 1000), ...extra })

const makeSock = (over = {}) => {
  const sock = {
    ev: new EventEmitter(), ws: new EventEmitter(), user: { id: ME, lid: ME_LID }, read: [], sent: [],
    readMessages: async keys => { sock.read.push(...keys) },
    sendMessage: async (to, content, options) => {
      const id = `R${sock.sent.length}`
      sock.sent.push({ to, content, options, id })
      setImmediate(() => sock.ws.emit('CB:ack,class:message', { attrs: { id, ...(over.rejectRoutes?.includes(to + (options?.statusJidList ? '*' : '')) ? { error: '479' } : {}) } }))
      return { key: { id } }
    },
    signalRepository: { lidMapping: { getLIDForPN: async () => LID, getPNForLID: async () => PN } },
    ...over.sock
  }
  return sock
}

test('isStatusMessage accepts real statuses only', () => {
  assert.equal(isStatusMessage(status('A')), true)
  assert.equal(isStatusMessage(status('B', { message: { reactionMessage: {} } })), false)
  assert.equal(isStatusMessage(status('C', { message: { protocolMessage: {} } })), false)
  assert.equal(isStatusMessage({ ...status('D'), key: { ...status('D').key, fromMe: true } }), false)
  assert.equal(isStatusMessage(status('E', { messageTimestamp: 1 })), false)
  assert.equal(isStatusMessage(status('F', { messageTimestamp: 1 }), { maxAgeSec: 0 }), true)
  assert.equal(isStatusMessage({ ...status('G'), key: { remoteJid: PN, id: 'G', participant: PN } }), false)
})

test('markStatusSeen forces the status chat and accepts keys, messages and lists', async () => {
  const sock = makeSock()
  const r = await markStatusSeen(sock, [status('A'), { id: 'B', participant: PN, remoteJid: 'whatever' }])
  assert.equal(r.seen, 2)
  assert.deepEqual(sock.read.map(k => [k.remoteJid, k.id]), [['status@broadcast', 'A'], ['status@broadcast', 'B']])
  await assert.rejects(() => markStatusSeen(sock, {}), /id is required/)
})

test('statusReact goes out on every route with the right addressing and reports acks', async () => {
  const sock = makeSock()
  const r = await reactToStatus(sock, status('S1'), '🔥')
  assert.equal(r.ok, true)
  assert.equal(r.accepted, 4)
  assert.deepEqual(r.routes.map(x => x.route).sort(), ['broadcast-lid', 'broadcast-pn', 'dm-lid', 'dm-pn'])
  const byRoute = Object.fromEntries(sock.sent.map(s => [s.options?.statusJidList ? (s.options.statusJidList[0].endsWith('@lid') ? 'broadcast-lid' : 'broadcast-pn') : (s.to.endsWith('@lid') ? 'dm-lid' : 'dm-pn'), s]))
  assert.deepEqual(byRoute['broadcast-pn'].options.statusJidList.sort(), [ME, PN].sort())
  assert.deepEqual(byRoute['broadcast-lid'].options.statusJidList.sort(), [LID, ME_LID].sort())
  assert.equal(byRoute['dm-lid'].to, LID)
  assert.equal(byRoute['dm-pn'].to, PN)
  const react = byRoute['dm-pn'].content.react
  assert.equal(react.text, '🔥')
  assert.equal(react.key.remoteJid, 'status@broadcast')
  assert.equal(react.key.fromMe, false)
  assert.equal(sock.read.length, 1, 'marks the status as seen by default')
})

test('a route the server rejects is reported, and all routes rejected throws', async () => {
  const some = makeSock({ rejectRoutes: [LID] })
  const r = await reactToStatus(some, status('S2'))
  assert.equal(r.accepted, 3)
  assert.equal(r.routes.find(x => x.route === 'dm-lid').ok, false)
  assert.equal(r.routes.find(x => x.route === 'dm-lid').error, '479')
  const none = makeSock({ sock: { sendMessage: async () => { throw new Error('boom') } } })
  await assert.rejects(() => reactToStatus(none, status('S3')), e => /not accepted on any route/.test(e.message) && e.routes.length === 4)
  const quiet = await reactToStatus(none, status('S3'), '💚', { throwOnFail: false })
  assert.equal(quiet.ok, false)
})

test('markSeen: false does not send a read receipt', async () => {
  const sock = makeSock()
  await reactToStatus(sock, status('S4'), '💚', { markSeen: false })
  assert.equal(sock.read.length, 0)
})

test('autoStatus views new statuses once, ignores reactions, old and own ones', async () => {
  const sock = makeSock()
  const seen = []
  const h = createAutoStatusHandler(sock, { delayRangeMs: [0, 0], onSeen: m => seen.push(m.key.id) })
  const emit = (...messages) => sock.ev.emit('messages.upsert', { messages, type: 'notify' })
  emit(status('N1'), status('N1'), status('N2', { message: { reactionMessage: {} } }), status('N3', { messageTimestamp: 5 }), { key: { remoteJid: PN, id: 'X' }, message: { conversation: 'hi' } })
  await new Promise(r => setTimeout(r, 60))
  assert.deepEqual(seen, ['N1'])
  assert.equal(h.seenCount, 1)
  assert.equal(sock.sent.length, 0, 'no reaction unless asked')
  h.stop()
  emit(status('N4'))
  await new Promise(r => setTimeout(r, 40))
  assert.deepEqual(seen, ['N1'], 'stopped')
})

test('autoStatus with react reacts and does not mark seen twice', async () => {
  const sock = makeSock()
  const results = []
  createAutoStatusHandler(sock, { view: false, react: true, emojis: ['🔥'], delayRangeMs: [0, 0], onReact: (m, r) => results.push(r.accepted) })
  sock.ev.emit('messages.upsert', { messages: [status('P1')], type: 'notify' })
  await new Promise(r => setTimeout(r, 120))
  assert.deepEqual(results, [4])
  assert.equal(sock.read.length, 1)
})

test('bindStatus adds the methods; config.autoStatus starts the watcher', async () => {
  const sock = makeSock()
  bindStatus(sock, {})
  for (const name of ['markStatusSeen', 'readStatus', 'statusReact', 'reactStatus', 'enableAutoStatus', 'isStatusMessage']) assert.equal(typeof sock[name], 'function', name)
  assert.equal(sock.autoStatusHandler, undefined)
  const on = makeSock()
  bindStatus(on, { autoStatus: true })
  assert.equal(on.autoStatusHandler.config.view, true)
  assert.equal(on.autoStatusHandler.config.react, false)
})

test('a <status> stanza with content is handled as a message; one without is acked', async () => {
  const h = await makeHarness()
  try {
    await h.settle(300)
    const upserts = []
    h.sock.ev.on('messages.upsert', u => upserts.push(...u.messages))
    h.sent.length = 0
    const plain = Buffer.from(proto.Message.encode({ conversation: 'halo status' }).finish())
    h.sock.ws.emit('CB:status', { tag: 'status', attrs: { from: 'status@broadcast', participant: PN, id: 'ST1', t: '1700000000', type: 'text' }, content: [{ tag: 'plaintext', attrs: {}, content: plain }] })
    await h.settle(300)
    const got = upserts.find(m => m.key.id === 'ST1')
    assert.ok(got, 'status reached messages.upsert')
    assert.equal(got.key.remoteJid, 'status@broadcast')
    assert.equal(got.message.conversation, 'halo status')
    h.sock.ws.emit('CB:status', { tag: 'status', attrs: { from: 'status@broadcast', participant: PN, id: 'ST2' }, content: [] })
    await h.settle(200)
    const ack = h.sent.find(n => n.tag === 'ack' && n.attrs.id === 'ST2')
    assert.ok(ack, 'empty status acked')
    assert.equal(ack.attrs.class, 'status')
    assert.equal(ack.attrs.to, 'status@broadcast')
    assert.equal(ack.attrs.participant, PN)
  } finally { await h.close() }
})
