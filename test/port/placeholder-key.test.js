import test from 'node:test'
import assert from 'node:assert/strict'
import { buildPlaceholderResendKey } from '../../lib/Utils/process-message.js'

const ME = '6285141691505:8@s.whatsapp.net'
const ME_LID = '219353324744784:8@lid'

test('one-to-one: no participant, device suffix stripped', () => {
  const key = buildPlaceholderResendKey({ remoteJid: '6281234567890:5@s.whatsapp.net', fromMe: false, id: 'A' }, ME, ME_LID)
  assert.deepEqual(key, { remoteJid: '6281234567890@s.whatsapp.net', fromMe: false, id: 'A' })
  assert.equal('participant' in key, false)
})

test('group: participant kept and cleaned of its device', () => {
  const key = buildPlaceholderResendKey({ remoteJid: '120363000000000000@g.us', fromMe: false, id: 'B', participant: '9988776655:3@lid' }, ME, ME_LID)
  assert.equal(key.remoteJid, '120363000000000000@g.us')
  assert.equal(key.participant, '9988776655@lid')
})

test('your own message never carries a participant', () => {
  const key = buildPlaceholderResendKey({ remoteJid: '120363000000000000@g.us', fromMe: true, id: 'C', participant: ME }, ME, ME_LID)
  assert.equal('participant' in key, false)
})

test('the caller key is not modified', () => {
  const original = { remoteJid: '6281234567890:5@s.whatsapp.net', fromMe: false, id: 'D' }
  buildPlaceholderResendKey(original, ME, ME_LID)
  assert.equal(original.remoteJid, '6281234567890:5@s.whatsapp.net')
})
