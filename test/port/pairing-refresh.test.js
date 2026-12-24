import { test } from 'node:test'
import assert from 'node:assert/strict'
import pino from 'pino'
import { initAuthCreds } from '../../lib/index.js'
import { makeHarness, memoryKeys } from './helpers/net.js'

const withoutMe = () => ({ ...initAuthCreds(), registered: false })
const pairDevice = refs => ({
  tag: 'iq',
  attrs: { type: 'set', id: 'pd1', from: 's.whatsapp.net' },
  content: [{ tag: 'pair-device', attrs: {}, content: refs.map(r => ({ tag: 'ref', attrs: {}, content: Buffer.from(r) })) }]
})
const refresh = child => ({ tag: 'notification', attrs: { type: 'companion_reg_refresh', id: 'r1', from: 's.whatsapp.net' }, content: [{ tag: 'companion_reg_refresh', attrs: {} , ...(child || {}) }] })

test('companion_reg_refresh while a QR is up: new adv secret, same ref, new QR', async () => {
  const creds = withoutMe()
  const h = await makeHarness({ config: { auth: { creds, keys: memoryKeys() }, logger: pino({ level: 'silent' }) } })
  try {
    await h.settle(300)
    const qrs = []
    const updates = []
    h.sock.ev.on('connection.update', u => { if (u.qr) qrs.push(u.qr) })
    h.sock.ev.on('creds.update', u => { if (u.advSecretKey) updates.push(u.advSecretKey) })

    h.sock.ws.emit('CB:iq,type:set,pair-device', pairDevice(['REF-ONE', 'REF-TWO']))
    await h.settle(200)
    assert.equal(qrs.length, 1)
    const oldAdv = creds.advSecretKey
    assert.ok(qrs[0].includes('#REF-ONE,'))
    assert.ok(qrs[0].includes(oldAdv))

    h.sock.ws.emit('CB:notification,type:companion_reg_refresh', refresh())
    await h.settle(200)
    assert.equal(updates.length, 1)
    assert.notEqual(updates[0], oldAdv)
    assert.equal(creds.advSecretKey, updates[0])
    assert.equal(qrs.length, 2, 'the QR is drawn again')
    assert.ok(qrs[1].includes('#REF-ONE,'), 'same ref, no ref is burned')
    assert.ok(qrs[1].includes(updates[0]) && !qrs[1].includes(oldAdv))
  } finally {
    await h.close()
  }
})

test('companion_reg_refresh is ignored once a device is already being paired, or without its child', async () => {
  const h = await makeHarness() // creds have `me`
  try {
    await h.settle(300)
    const before = h.sock.authState.creds.advSecretKey
    const seen = []
    h.sock.ev.on('creds.update', u => { if (u.advSecretKey) seen.push(u) })
    h.sock.ws.emit('CB:notification,type:companion_reg_refresh', refresh())
    h.sock.ws.emit('CB:notification,type:companion_reg_refresh', { tag: 'notification', attrs: { type: 'companion_reg_refresh', id: 'r2' }, content: [] })
    await h.settle(150)
    assert.equal(seen.length, 0)
    assert.equal(h.sock.authState.creds.advSecretKey, before)
  } finally {
    await h.close()
  }
})
