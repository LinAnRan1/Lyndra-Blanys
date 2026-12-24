import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { getAggregateVotesInPollMessage } from '../../lib/index.js'

const sha = s => createHash('sha256').update(s).digest()
const key = id => ({ remoteJid: '123@g.us', id, fromMe: false, participant: '6281@s.whatsapp.net' })

test('photo poll votes: an option is counted whether the vote names it by its name hash or by its option hash, and listed once', () => {
  const optionHash = createHash('sha256').update('whatever').digest('hex')
  const message = { pollCreationMessageV3: { name: 'p', options: [{ optionName: 'Satu', optionHash }, { optionName: 'Dua' }] } }
  const result = getAggregateVotesInPollMessage({
    message,
    pollUpdates: [
      { pollUpdateMessageKey: key('a'), vote: { selectedOptions: [Buffer.from(optionHash, 'hex')] } },
      { pollUpdateMessageKey: key('b'), vote: { selectedOptions: [sha('Satu')] } },
      { pollUpdateMessageKey: key('c'), vote: { selectedOptions: [sha('Dua')] } }
    ]
  }, '6285@s.whatsapp.net')
  assert.equal(result.length, 2, 'two options, not three entries')
  assert.equal(result.find(o => o.name === 'Satu').voters.length, 2)
  assert.equal(result.find(o => o.name === 'Dua').voters.length, 1)
})

test('text poll votes are unchanged', () => {
  const message = { pollCreationMessage: { name: 'p', options: [{ optionName: 'A' }, { optionName: 'B' }] } }
  const result = getAggregateVotesInPollMessage({ message, pollUpdates: [{ pollUpdateMessageKey: key('a'), vote: { selectedOptions: [sha('A')] } }] }, '6285@s.whatsapp.net')
  assert.deepEqual(result.map(o => [o.name, o.voters.length]), [['A', 1], ['B', 0]])
})
