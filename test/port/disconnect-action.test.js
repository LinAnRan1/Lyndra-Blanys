import test from 'node:test'
import assert from 'node:assert/strict'
import { Boom } from '@hapi/boom'
import { getDisconnectAction, DisconnectReason } from '../../lib/index.js'

const dc = code => ({ error: new Boom('x', { statusCode: code }) })

test('getDisconnectAction: what to do per close code', () => {
  assert.deepEqual([DisconnectReason.loggedOut, getDisconnectAction(dc(401)).reconnect, getDisconnectAction(dc(401)).clearSession], [401, false, true])
  const bad = getDisconnectAction(dc(500))
  assert.equal(bad.reconnect, false)
  assert.equal(bad.clearSession, false, 'a 500 does not wipe the session on its own')
  assert.equal(getDisconnectAction(dc(440)).reconnect, false)
  const restart = getDisconnectAction(dc(515))
  assert.deepEqual([restart.reconnect, restart.delayMs], [true, 0])
})

test('getDisconnectAction: other drops back off and give up', () => {
  assert.equal(getDisconnectAction(dc(428), { attempt: 0 }).delayMs, 3000)
  assert.equal(getDisconnectAction(dc(428), { attempt: 2 }).delayMs, 12000)
  assert.equal(getDisconnectAction(dc(428), { attempt: 7 }).delayMs, 60000)
  assert.equal(getDisconnectAction(dc(428), { attempt: 8 }).reconnect, false)
  assert.equal(getDisconnectAction(undefined).reconnect, true)
})
