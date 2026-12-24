import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeHarness } from './helpers/net.js'

const GROUP = '120363000000000001@g.us'
const PEER = '6285111111111@s.whatsapp.net'

const groupAnswer = node => ({
  tag: 'iq',
  attrs: { type: 'result', from: GROUP },
  content: [{
    tag: 'group',
    attrs: { id: GROUP.split('@')[0], subject: 'burst', creation: '1700000000', creator: PEER, addressing_mode: 'pn' },
    content: [{ tag: 'participant', attrs: { jid: PEER } }]
  }]
})

test('a burst of groupMetadata calls for one group sends a single query', async () => {
  let queries = 0
  const h = await makeHarness({
    respond: async node => {
      if (node.tag === 'iq' && node.attrs.xmlns === 'w:g2' && node.attrs.to === GROUP) {
        queries++
        await new Promise(r => setTimeout(r, 30)) // the server takes a moment, so the calls overlap
        return groupAnswer(node)
      }
    }
  })
  try {
    await h.settle(400)
    const results = await Promise.all(Array.from({ length: 50 }, () => h.sock.groupMetadata(GROUP)))
    assert.equal(queries, 1, `expected 1 group query, the server saw ${queries}`)
    assert.equal(results.length, 50)
    assert.equal(results[0].subject, 'burst')
    // after the burst finished, a new call asks the server again (no stale data is kept)
    await h.sock.groupMetadata(GROUP)
    assert.equal(queries, 2)
  } finally {
    await h.close()
  }
})
