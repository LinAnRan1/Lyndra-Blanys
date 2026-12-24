import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeHarness } from './helpers/net.js'

test('capture is on by default (no config needed); viewOnceCache: false turns it off', async () => {
  const on = await makeHarness({})
  const off = await makeHarness({ config: { viewOnceCache: false } })
  try {
    assert.equal(typeof on.sock.readViewOnce, 'function')
    assert.equal(typeof on.sock.sendRvo, 'function')
    assert.ok(on.sock.viewOnce)
    assert.equal(off.sock.viewOnce, undefined)
    // off: the methods still exist and say what to turn on
    for (const name of ['readViewOnce', 'sendRvo', 'sendrvo', 'rvo']) {
      assert.equal(typeof off.sock[name], 'function', name)
    }
    await assert.rejects(() => off.sock.sendRvo('x@g.us', {}), /viewOnceCache: true/)
    await assert.rejects(() => off.sock.rvo({}), /viewOnceCache: true/)
    assert.equal(off.sock.rvoInfo().enabled, false)
    assert.equal(on.sock.rvoInfo().enabled, true)
  } finally {
    await on.close()
    await off.close()
  }
})

test('bindViewOnce is exported so a running socket can enable the capture without a restart', async () => {
  const lib = await import('../../lib/index.js')
  assert.equal(typeof lib.bindViewOnce, 'function')
  const h = await makeHarness({ config: { viewOnceCache: false } })
  try {
    assert.equal(h.sock.viewOnce, undefined)
    lib.bindViewOnce(h.sock, { viewOnceCache: true })
    assert.equal(typeof h.sock.readViewOnce, 'function')
    assert.equal(typeof h.sock.sendRvo, 'function')
  } finally { await h.close() }
})
