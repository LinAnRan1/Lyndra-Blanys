import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeHarness } from './helpers/net.js'

const PN = '6281234567890@s.whatsapp.net'
const LID = '226663140991110@lid'
const dev = (user, server, ...ids) => ids.map(device => ({ user, server, device }))
const DEVICES = {
  '6281234567890': dev('6281234567890', 's.whatsapp.net', 0),
  '226663140991110': dev('226663140991110', 'lid', 0),
  '6285000000001': dev('6285000000001', 's.whatsapp.net', 0, 1),
  '999000000001': dev('999000000001', 'lid', 0, 1)
}

const retryReceipt = (from, id) => ({
  tag: 'receipt',
  attrs: { from, id, type: 'retry', t: '1700000000' },
  content: [
    { tag: 'retry', attrs: { count: '1', id, t: '1700000000', v: '1' } },
    { tag: 'registration', attrs: {}, content: Buffer.from([0, 0, 0, 7]) }
  ]
})

const run = async (storedUnder, receiptFrom, withMapping) => {
  const asked = []
  const h = await makeHarness({
    devices: DEVICES,
    config: {
      getMessage: async key => {
        asked.push(key.remoteJid)
        return key.remoteJid === storedUnder ? { conversation: 'tersimpan' } : undefined
      }
    }
  })
  try {
    await h.settle(300)
    if (withMapping) await h.sock.signalRepository.lidMapping.storeLIDPNMappings([{ lid: LID, pn: PN }])
    h.sent.length = 0
    h.sock.ws.emit('CB:receipt', retryReceipt(receiptFrom, 'RETRY-1'))
    await h.settle(400)
    return { resent: h.messages().length, asked }
  } finally {
    await h.close()
  }
}

test('retry from a LID chat for a message stored under the phone number: the message is found and resent', async () => {
  const r = await run(PN, LID, true)
  assert.equal(r.resent, 1)
  assert.ok(r.asked.includes(PN))
})

test('retry from a phone number chat for a message stored under the LID: found too', async () => {
  const r = await run(LID, PN, true)
  assert.equal(r.resent, 1)
  assert.ok(r.asked.includes(LID))
})

test('without a stored mapping nothing is guessed: the message stays "not available"', async () => {
  const r = await run(PN, LID, false)
  assert.equal(r.resent, 0)
})

test('same address as before still works', async () => {
  const r = await run(PN, PN, false)
  assert.equal(r.resent, 1)
})
