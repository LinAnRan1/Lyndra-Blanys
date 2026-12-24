import test from 'node:test'
import assert from 'node:assert/strict'
import { proto } from '../../WAProto/index.js'

const roundTrip = (Type, obj) => Type.decode(Type.encode(Type.create(obj)).finish())

test('new proto fields survive an encode/decode round trip', () => {
  const sa = { url: 'u', mimetype: 'audio/ogg', fileLength: 10, seconds: 3, directPath: '/d', mediaKeyTimestamp: 5, waveform: Buffer.from([1, 2]) }
  const audio = roundTrip(proto.StickerAudio, sa)
  assert.equal(audio.url, 'u')
  assert.equal(audio.seconds, 3)
  assert.deepEqual([...audio.waveform], [1, 2])

  assert.equal(roundTrip(proto.Message.AudioMessage, { caption: 'cap' }).caption, 'cap')
  assert.equal(roundTrip(proto.Message.PollCreationMessage, { name: 'p', shuffleOptions: true }).shuffleOptions, true)
  const pay = roundTrip(proto.Message.SendPaymentMessage, { gift: { version: 1, look: 'x', design: 2, occasion: 3 } })
  assert.equal(pay.gift.look, 'x')
  assert.equal(pay.gift.occasion, 3)

  const opaque = roundTrip(proto.MsgOpaqueData, { reportingTokenContentInfo: { content: Buffer.from('ab'), version: 2 } })
  assert.equal(opaque.reportingTokenContentInfo.version, 2)
  assert.equal(Buffer.from(opaque.reportingTokenContentInfo.content).toString(), 'ab')

  assert.equal(roundTrip(proto.StatusAttribution.StatusTemplate, { isAiGenerated: true, categoryId: 'c' }).categoryId, 'c')
  assert.equal(roundTrip(proto.StickerMetadata, { audio: sa }).audio.mimetype, 'audio/ogg')
  assert.equal(roundTrip(proto.SyncActionValue.StickerAction, { audio: sa }).audio.seconds, 3)
  assert.equal(roundTrip(proto.SyncActionValue.UnarchiveChatsSetting, { unarchiveChannels: true }).unarchiveChannels, true)

  const msg = roundTrip(proto.Message, { audioStickerPackMessage: { message: { conversation: 'hi' } } })
  assert.equal(msg.audioStickerPackMessage.message.conversation, 'hi')
})

test('new field numbers produce the expected wire tags', () => {
  // tag byte = (field << 3) | wireType
  const first = (Type, obj) => Type.encode(Type.create(obj)).finish()[0]
  assert.deepEqual([...proto.Message.PollCreationMessage.encode({ shuffleOptions: true }).finish()], [96, 1])
  assert.deepEqual([...proto.SyncActionValue.UnarchiveChatsSetting.encode({ unarchiveChannels: true }).finish()], [16, 1])
  assert.deepEqual([...proto.StatusAttribution.StatusTemplate.encode({ isAiGenerated: true }).finish()], [32, 1])
})
