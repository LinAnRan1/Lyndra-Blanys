import test from 'node:test'
import assert from 'node:assert/strict'
import { executeWMexQuery } from '../../lib/Socket/mex.js'

const answer = content => async () => ({ tag: 'iq', attrs: {}, content: [{ tag: 'result', attrs: {}, content }] })
const run = content => executeWMexQuery({}, '1', 'xwa2_newsletter', answer(content), () => 'tag')

test('JSON answers still work', async () => {
  const r = await run(Buffer.from(JSON.stringify({ data: { xwa2_newsletter: { id: '1203@newsletter' } } })))
  assert.equal(r.id, '1203@newsletter')
})

test('GraphQL errors still throw', async () => {
  await assert.rejects(run(Buffer.from(JSON.stringify({ errors: [{ message: 'Bad Request' }] }))), /Bad Request/)
})

test('protobuf answer: field 1 is the jid (the bytes seen on a real bot: 0a 1d + jid)', async () => {
  const jid = '120363409319048629@newsletter'
  assert.equal(jid.length, 29) // 0x1d
  const r = await run(Buffer.concat([Buffer.from([0x0a, 0x1d]), Buffer.from(jid)]))
  assert.equal(r.id, jid)
  assert.equal(r.__protobuf[1], jid)
})

test('protobuf answer with extra fields keeps them', async () => {
  const jid = '120363409319048629@newsletter'
  const name = Buffer.from('Channel')
  const buf = Buffer.concat([Buffer.from([0x0a, 0x1d]), Buffer.from(jid), Buffer.from([0x12, name.length]), name, Buffer.from([0x18, 0x2a])])
  const r = await run(buf)
  assert.equal(r.id, jid)
  assert.equal(r.__protobuf[2], 'Channel')
  assert.equal(r.__protobuf[3], 42)
})

test('garbage answer gives a clear error, not a SyntaxError', async () => {
  await assert.rejects(run(Buffer.from([0xff, 0xfe, 0x00, 0x01])), err => err.output?.statusCode === 502 && /neither JSON nor/.test(err.message))
})

test('JSON with junk bytes in front is still read', async () => {
  const r = await run(Buffer.concat([Buffer.from([0x00, 0xef, 0xbf, 0xbd, 0x31]), Buffer.from(JSON.stringify({ data: { xwa2_newsletter: { id: '1203@newsletter' } } }))]))
  assert.equal(r.id, '1203@newsletter')
})
