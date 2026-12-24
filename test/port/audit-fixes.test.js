import test from 'node:test'
import assert from 'node:assert/strict'
import WebSocket from 'ws'
import { URL } from 'node:url'
import {
  Browsers, appropriateBrowser, isAndroidBrowser, fetchLatestBaileysVersion,
  generateLoginNode, generateRegistrationNode, addTransactionCapability, proto
} from '../../lib/index.js'
import { LIDMappingStore } from '../../lib/Signal/lid-mapping.js'
import { WebSocketClient } from '../../lib/Socket/Client/websocket.js'
import { makeWASocket } from '../../lib/index.js'

const quiet = { level: 'silent', trace() {}, debug() {}, info() {}, warn() {}, error() {}, child() { return this } }

test('appropriate browser: validated name and version with fallbacks', () => {
  assert.deepEqual(appropriateBrowser('Chrome', 'linux', '6.1.0-23-amd64'), ['Ubuntu', 'Chrome', '6.1.0-23-amd64'])
  assert.deepEqual(appropriateBrowser('Chrome', 'darwin', '23.4.0'), ['Mac OS', 'Chrome', '23.4.0'])
  assert.deepEqual(appropriateBrowser('Chrome', 'android', '5.10.0'), ['Android', 'Chrome', '5.10.0'])
  assert.deepEqual(appropriateBrowser('Chrome', 'android', ''), ['Android', 'Chrome', '14.0.0'], 'empty release uses the default for that OS')
  assert.deepEqual(appropriateBrowser('Chrome', 'win32', 'not a version!'), ['Windows', 'Chrome', '10.0.22631'])
  assert.deepEqual(appropriateBrowser('<bad name>', 'linux', '6.1.0')[1], 'Chrome')
  assert.deepEqual(appropriateBrowser('Chrome', 'aix-unknown', '1.0'), ['Ubuntu', 'Chrome', '1.0'])
  assert.equal(typeof Browsers.appropriate('Chrome')[2], 'string')
})

test('Android is detected at either position of the browser tuple', () => {
  assert.equal(isAndroidBrowser(Browsers.android('Chrome')), true) // ['Chrome', 'Android', '']
  assert.equal(isAndroidBrowser(['Android', 'Chrome', '14.0.0']), true)
  assert.equal(isAndroidBrowser(Browsers.ubuntu('Chrome')), false)
  assert.equal(isAndroidBrowser(undefined), false)
})

test('login and registration payloads follow the Android detection', () => {
  const cfg = browser => ({ browser, version: [2, 3000, 1], countryCode: 'US', pushName: '', syncFullHistory: false, shouldSyncHistoryMessage: () => true })
  const web = generateLoginNode('6281234567890:1@s.whatsapp.net', cfg(['Ubuntu', 'Chrome', '22.04.4']))
  assert.equal(web.userAgent.platform, proto.ClientPayload.UserAgent.Platform.WEB)
  assert.ok(web.webInfo)
  for (const tuple of [['Android', 'Chrome', '14.0.0'], ['Chrome', 'Android', '']]) {
    const a = generateLoginNode('6281234567890:1@s.whatsapp.net', cfg(tuple))
    assert.equal(a.userAgent.platform, proto.ClientPayload.UserAgent.Platform.ANDROID, JSON.stringify(tuple))
    assert.ok(!a.webInfo, 'no web info for the Android client')
  }
  const reg = generateRegistrationNode({
    registrationId: 1, signedPreKey: { keyId: 1, keyPair: { public: Buffer.alloc(32), private: Buffer.alloc(32) }, signature: Buffer.alloc(64) },
    signedIdentityKey: { public: Buffer.alloc(32), private: Buffer.alloc(32) }
  }, cfg(['Android', 'Chrome', '14.0.0']))
  const props = proto.DeviceProps.decode(reg.devicePairingData.deviceProps)
  assert.equal(props.platformType, proto.DeviceProps.PlatformType.ANDROID_PHONE)
})

test('fetchLatestBaileysVersion finds the version on any line', async () => {
  const real = globalThis.fetch
  globalThis.fetch = async () => ({ ok: true, text: async () => `// header\n`.repeat(30) + `const version = [2, 3000, 1234567]\nexport default {}\n` })
  try {
    const { version, isLatest } = await fetchLatestBaileysVersion()
    assert.deepEqual(version, [2, 3000, 1234567])
    assert.equal(isLatest, true)
  } finally { globalThis.fetch = real }
})

test('LID/PN pair that arrives swapped is stored the right way round', async () => {
  let written
  const keys = {
    get: async () => ({}),
    set: async data => { written = { ...(written || {}), ...data['lid-mapping'] } },
    transaction: async work => work()
  }
  const store = new LIDMappingStore(keys, quiet)
  await store.storeLIDPNMappings([{ lid: '6281234567890@s.whatsapp.net', pn: '99887766@lid' }])
  assert.equal(written['6281234567890'], '99887766', 'PN user maps to the LID user')
  assert.equal(written['99887766_reverse'], '6281234567890')
})

test('a transaction whose key equals a key type does not deadlock its own reads', async () => {
  const state = { get: async (type, ids) => Object.fromEntries(ids.map(i => [i, { v: i }])), set: async () => {} }
  const keys = addTransactionCapability(state, quiet, { maxCommitRetries: 2, delayBetweenTriesMs: 5 })
  const done = keys.transaction(async () => keys.get('session', ['a']), 'session')
  const outcome = await Promise.race([done.then(() => 'ok'), new Promise(r => setTimeout(() => r('deadlock'), 1500))])
  assert.equal(outcome, 'ok')
})

test('closing a WebSocketClient whose socket is already CLOSED returns', async () => {
  const client = new WebSocketClient(new URL('wss://example.invalid'), { waWebSocketUrl: 'wss://example.invalid' })
  client.socket = { readyState: WebSocket.CLOSED, close() {}, once() {} }
  const outcome = await Promise.race([client.close().then(() => 'closed'), new Promise(r => setTimeout(() => r('hang'), 1000))])
  assert.equal(outcome, 'closed')
  assert.equal(client.socket, null)
})

test('edge routing info is sent on wss connections', () => {
  const sock = makeWASocket({
    waWebSocketUrl: 'wss://example.invalid/ws/chat',
    auth: { creds: { routingInfo: Buffer.from([1, 2, 3]), noiseKey: undefined }, keys: { get: async () => ({}), set: async () => {}, transaction: async w => w(), isInTransaction: () => false } },
    logger: quiet
  })
  try {
    assert.equal(sock.ws.url.searchParams.get('ED'), Buffer.from([1, 2, 3]).toString('base64url'))
  } finally { try { sock.end(undefined) } catch {} }
})
