import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateLoginNode, generateRegistrationNode } from '../../lib/Utils/validate-connection.js'
import { proto } from '../../lib/index.js'

const base = { version: [2, 3000, 1], browser: ['Ubuntu', 'Chrome', '22.04.4'], countryCode: 'US', syncFullHistory: false }
const jid = '6281234567890:1@s.whatsapp.net'

test('spoofAndroid logs in as Android without changing the browser tuple', () => {
  const config = { ...base, viewOnceCache: { spoofAndroid: true } }
  const p = generateLoginNode(jid, config)
  assert.equal(p.userAgent.platform, proto.ClientPayload.UserAgent.Platform.ANDROID)
  assert.equal(p.userAgent.device, 'Android')
  assert.equal(p.webInfo, null)
  assert.deepEqual(config.browser, ['Ubuntu', 'Chrome', '22.04.4'])
})

test('viewOnceCache: true (or an object) logs in as Android by default', () => {
  for (const viewOnceCache of [true, {}, { ttl: 1000 }]) {
    const p = generateLoginNode(jid, { ...base, viewOnceCache })
    assert.equal(p.userAgent.platform, proto.ClientPayload.UserAgent.Platform.ANDROID)
    assert.equal(p.webInfo, null)
  }
})

test('without viewOnceCache, or with spoofAndroid: false, the login stays Web', () => {
  for (const viewOnceCache of [undefined, false, { spoofAndroid: false }]) {
    const p = generateLoginNode(jid, { ...base, viewOnceCache })
    assert.equal(p.userAgent.platform, proto.ClientPayload.UserAgent.Platform.WEB)
    assert.ok(p.webInfo)
  }
})

test('the identity of the last login is remembered for sock.rvoInfo()', async () => {
  const { getLoginIdentity } = await import('../../lib/Utils/login-identity.js')
  generateLoginNode(jid, { ...base, viewOnceCache: true })
  assert.equal(getLoginIdentity(), 'android')
  generateLoginNode(jid, { ...base })
  assert.equal(getLoginIdentity(), 'web')
  generateLoginNode(jid, { ...base, viewOnceCache: { spoofAndroid: false } })
  assert.equal(getLoginIdentity(), 'web')
})
