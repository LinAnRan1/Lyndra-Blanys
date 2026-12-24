import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { makeInMemoryStore, makeOrderedDictionary, toBuffer } from '../../lib/index.js'
import { MessageRetryManager } from '../../lib/Utils/message-retry-manager.js'
import { setBoundedMapEntry, setBoundedObjectEntry, resolvePositive } from '../../lib/Utils/bounded.js'

const msg = (jid, id) => ({ key: { remoteJid: jid, id, fromMe: false }, messageTimestamp: 1 })

test('bounded helpers evict the oldest entry', () => {
  const map = new Map()
  for (let i = 0; i < 5; i++) setBoundedMapEntry(map, `k${i}`, i, 3)
  assert.deepEqual([...map.keys()], ['k2', 'k3', 'k4'])
  const obj = {}
  for (let i = 0; i < 5; i++) setBoundedObjectEntry(obj, `k${i}`, i, 3)
  assert.deepEqual(Object.keys(obj), ['k2', 'k3', 'k4'])
  assert.throws(() => resolvePositive(-1, 5, 'x'), /positive integer/)
  assert.equal(resolvePositive(undefined, 5), 5)
})

test('ordered dictionary keeps at most maxItems', () => {
  const d = makeOrderedDictionary(m => m.key.id, { maxItems: 3 })
  for (let i = 0; i < 6; i++) d.upsert(msg('a@s.whatsapp.net', `m${i}`), 'append')
  assert.deepEqual(d.array.map(m => m.key.id), ['m3', 'm4', 'm5'])
  assert.equal(d.get('m0'), undefined)
})

test('in-memory store caps messages, contacts, presences and unbinds on close', () => {
  const store = makeInMemoryStore({ maxMessagesPerChat: 3, maxContacts: 2, maxPresences: 2, maxChats: 2 })
  const ev = new EventEmitter()
  store.bind(ev)
  ev.emit('messages.upsert', { type: 'notify', messages: Array.from({ length: 10 }, (_, i) => msg('a@s.whatsapp.net', `m${i}`)) })
  assert.equal(store.messages['a@s.whatsapp.net'].array.length, 3)
  ev.emit('contacts.upsert', ['c1', 'c2', 'c3', 'c4'].map(id => ({ id: `${id}@s.whatsapp.net` })))
  assert.equal(Object.keys(store.contacts).length, 2)
  for (const id of ['p1', 'p2', 'p3', 'p4']) ev.emit('presence.update', { id: `${id}@s.whatsapp.net`, presences: {} })
  assert.equal(Object.keys(store.presences).length, 2)
  ev.emit('chats.upsert', ['x1', 'x2', 'x3', 'x4'].map(id => ({ id: `${id}@s.whatsapp.net`, conversationTimestamp: 1 })))
  assert.equal(store.chats.length, 2)

  assert.ok(ev.listenerCount('messages.upsert') > 0)
  store.close()
  assert.equal(ev.listenerCount('messages.upsert'), 0, 'close() removes every listener it added')
  assert.equal(Object.keys(store.contacts).length, 0)
  assert.equal(store.chats.length, 0)
  assert.throws(() => makeInMemoryStore({ maxChats: 0 }), /maxChats/)
})

test('toBuffer refuses a stream above maxBytes and closes it', async () => {
  const stream = Readable.from([Buffer.alloc(600), Buffer.alloc(600)])
  await assert.rejects(() => toBuffer(stream, { maxBytes: 1000 }), /byte limit/)
  assert.equal(stream.destroyed, true)
  assert.equal((await toBuffer(Readable.from([Buffer.alloc(10)]), { maxBytes: 1000 })).length, 10)
})

test('pending phone requests are capped', () => {
  const retry = new MessageRetryManager({ debug() {}, info() {}, warn() {}, error() {}, trace() {}, child() { return this } }, 5)
  for (let i = 0; i < 1100; i++) retry.schedulePhoneRequest(`id${i}`, () => {}, 60_000)
  assert.ok(Object.keys(retry.pendingPhoneRequests).length <= 1024)
  retry.clear()
  assert.equal(Object.keys(retry.pendingPhoneRequests).length, 0)
})
