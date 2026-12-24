import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeHarness } from './helpers/net.js'
import { UsernameMappingStore } from '../../lib/Signal/username-mapping.js'
import { parseUsernameNotification, normalizeUsernameJid } from '../../lib/Utils/username-notification.js'
import { decodeMessageNode } from '../../lib/Utils/decode-wa-message.js'
import { processContactAction } from '../../lib/Utils/sync-action-utils.js'

const quiet = { trace() {}, warn() {} }
const makeKeys = () => {
  const data = new Map()
  return {
    data,
    async get(type, ids) {
      const out = {}
      for (const id of ids) if (data.has(`${type}:${id}`)) out[id] = data.get(`${type}:${id}`)
      return out
    },
    async set(updates) {
      for (const [type, entries] of Object.entries(updates)) {
        for (const [id, v] of Object.entries(entries)) v === null ? data.delete(`${type}:${id}`) : data.set(`${type}:${id}`, v)
      }
    }
  }
}

test('store: both directions, case-insensitive, device suffix ignored', async () => {
  const store = new UsernameMappingStore(makeKeys(), quiet)
  await store.storeUsernameMappings([{ lid: '123:4@lid', username: '@Alice' }])
  assert.equal(await store.getLIDForUsername('alice'), '123@lid')
  assert.equal(await store.getLIDForUsername('@ALICE'), '123@lid')
  assert.equal(await store.getUsernameForLID('123:9@lid'), 'Alice')
  assert.equal(await store.getUsernameForLID('999@lid'), null)
})

test('store: survives a new instance on the same key store', async () => {
  const keys = makeKeys()
  await new UsernameMappingStore(keys, quiet).storeUsernameMappings([{ lid: '123@lid', username: 'Alice' }])
  const second = new UsernameMappingStore(keys, quiet)
  assert.equal(await second.getLIDForUsername('alice'), '123@lid')
  assert.deepEqual(await second.getUsernamesForLIDs(['123@lid']), [{ lid: '123@lid', username: 'Alice' }])
})

test('store: a new username releases the old one, a moved username releases the old LID', async () => {
  const keys = makeKeys()
  const store = new UsernameMappingStore(keys, quiet)
  await store.storeUsernameMappings([{ lid: '123@lid', username: 'alice' }])
  await store.storeUsernameMappings([{ lid: '123@lid', username: 'alice_new' }])
  assert.equal(await store.getLIDForUsername('alice'), null)
  assert.equal(await store.getLIDForUsername('alice_new'), '123@lid')

  await store.storeUsernameMappings([{ lid: '456@lid', username: 'alice_new' }])
  assert.equal(await store.getUsernameForLID('123@lid'), null)
  assert.equal(await store.getLIDForUsername('alice_new'), '456@lid')
  assert.deepEqual([...keys.data.keys()].sort(), ['username-mapping:lid:456', 'username-mapping:username:alice_new'])
})

test('store: invalid usernames and non-LID jids are ignored; delete removes both directions', async () => {
  const keys = makeKeys()
  const store = new UsernameMappingStore(keys, quiet)
  await store.storeUsernameMappings([
    { lid: '1@lid', username: 'x' }, // too short
    { lid: '2@lid', username: 'has space' },
    { lid: '3@s.whatsapp.net', username: 'validname' }, // not a LID
    { lid: '4@lid', username: 'whatsapp_fan' } // reserved word
  ])
  assert.equal(keys.data.size, 0)
  await store.storeUsernameMappings([{ lid: '5@lid', username: 'fine_name' }])
  await store.removeUsernameMappings(['5@lid'])
  assert.equal(keys.data.size, 0)
  assert.equal(await store.getLIDForUsername('fine_name'), null)
})

test('notifications: the four operations are parsed', () => {
  assert.equal(normalizeUsernameJid('123'), '123@lid')
  assert.equal(normalizeUsernameJid('123@lid'), '123@lid')
  const set = parseUsernameNotification('UsernameSetNotification', { xwa2_notify_username_on_change: { lid: '123', username: 'alice' } })
  assert.deepEqual([set.id, set.username, set.hasInfo, set.self], ['123@lid', 'alice', true, false])
  const del = parseUsernameNotification('UsernameDeleteNotification', { xwa2_notify_username_delete: { lid: '123@lid', display_name: 'Alice' } })
  assert.deepEqual([del.id, del.username, del.displayName, del.hasInfo], ['123@lid', null, 'Alice', true])
  const upd = parseUsernameNotification('UsernameUpdateNotification', { xwa2_notify_username_on_update_side_sub: { hash: 'abc' } })
  assert.deepEqual([upd.id, upd.hash], [null, 'abc'])
  const sync = parseUsernameNotification('AccountSyncUsernameNotification', {
    xwa2_notify_wa_user: { lid_jid: '123@lid', username_info: { username: 'alice', state: 'ACTIVE', pin: '1234', context: 'x' } }
  })
  assert.deepEqual([sync.self, sync.pin, sync.state, sync.context], [true, '1234', 'ACTIVE', 'x'])
  assert.equal(parseUsernameNotification('AccountSyncUsernameNotification', { xwa2_notify_wa_user: { lid_jid: '1@lid', username_info: { pin: 'abcd' } } }).pin, null)
  assert.equal(parseUsernameNotification('UsernameSetNotification', {}), null)
  assert.equal(parseUsernameNotification('Other', {}), null)
})

const ME = '6285000000001@s.whatsapp.net'
const decodeKey = attrs => decodeMessageNode({ tag: 'message', attrs: { t: '1', type: 'text', ...attrs }, content: [] }, ME, '999@lid').fullMessage.key

test('message key: username follows the direction, like PN and LID do', () => {
  const incoming = decodeKey({ id: 'U1', from: '999111@lid', username: 'alice' })
  assert.equal(incoming.remoteJidUsername, 'alice')
  const outgoing = decodeKey({ id: 'U2', from: ME, recipient: '999111@lid', username: 'me', peer_recipient_username: 'alice' })
  assert.equal(outgoing.remoteJidUsername, 'alice')
  const ownOnly = decodeKey({ id: 'U3', from: ME, recipient: '999111@lid', username: 'me' })
  assert.equal(ownOnly.remoteJidUsername, undefined, 'our own username is not used when fromMe')
  const group = decodeKey({ id: 'U4', from: '123@g.us', participant: '999111@lid', participant_username: 'alice', username: 'ignored' })
  assert.equal(group.participantUsername, 'alice')
  assert.equal(group.remoteJidUsername, undefined)
})

test('contact sync: a username on a LID contact becomes a mapping update', () => {
  const results = processContactAction({ fullName: 'A', username: 'alice' }, '123@lid')
  assert.deepEqual(results.find(r => r.event === 'username-mapping.update').data, { lid: '123@lid', username: 'alice' })
  const viaPn = processContactAction({ username: 'alice', lidJid: '123@lid' }, '6281@s.whatsapp.net')
  assert.deepEqual(viaPn.find(r => r.event === 'username-mapping.update').data, { lid: '123@lid', username: 'alice' })
  assert.equal(processContactAction({ fullName: 'A' }, '123@lid').some(r => r.event === 'username-mapping.update'), false)
  assert.equal(processContactAction({ username: 'alice' }, '6281@s.whatsapp.net').some(r => r.event === 'username-mapping.update'), false)
})

const mex = (op, data) => ({
  tag: 'notification',
  attrs: { type: 'mex', id: `n-${op}`, from: 's.whatsapp.net' },
  content: [{ tag: 'update', attrs: { op_name: op }, content: Buffer.from(JSON.stringify({ data })) }]
})

test('socket: a username notification fills the store, emits events, and lookups use it', async () => {
  const h = await makeHarness()
  try {
    await h.settle(300)
    const mapping = []
    const plain = []
    h.sock.ev.on('username-mapping.update', e => mapping.push(...(Array.isArray(e) ? e : [e])))
    h.sock.ev.on('username.update', e => plain.push(e))

    h.sock.ws.emit('CB:notification', mex('UsernameSetNotification', { xwa2_notify_username_on_change: { lid: '777000111', username: 'kage_bot' } }))
    await h.settle(200)
    assert.deepEqual(mapping.at(-1), { lid: '777000111@lid', username: 'kage_bot' })
    assert.equal(plain.at(-1).operation, 'UsernameSetNotification')
    assert.equal(await h.sock.getLIDForUsername('@Kage_Bot'), '777000111@lid')
    assert.equal(await h.sock.getUsernameForLID('777000111@lid'), 'kage_bot')
    const queriesBefore = h.iqs().filter(n => n.attrs.xmlns === 'usync').length
    await h.sock.getUsernameForLID('777000111@lid')
    assert.equal(h.iqs().filter(n => n.attrs.xmlns === 'usync').length, queriesBefore, 'a cached lookup sends nothing')

    h.sock.ws.emit('CB:notification', mex('UsernameDeleteNotification', { xwa2_notify_username_delete: { lid: '777000111', display_name: 'Kage' } }))
    await h.settle(200)
    assert.deepEqual(mapping.at(-1), { lid: '777000111@lid', username: null })
    assert.equal(await h.sock.signalRepository.usernameMapping.getUsernameForLID('777000111@lid'), null)
  } finally {
    await h.close()
  }
})

test('socket: getUsernameForLID refuses a phone jid without asking the server', async () => {
  const h = await makeHarness()
  try {
    await h.settle(300)
    const before = h.iqs().length
    assert.equal(await h.sock.getUsernameForLID('6281@s.whatsapp.net'), null)
    assert.equal(await h.sock.getLIDForUsername('   '), null)
    assert.equal(h.iqs().length, before)
  } finally {
    await h.close()
  }
})
