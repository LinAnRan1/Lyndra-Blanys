import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ActiveCall, VoipClient } from '../../lib/VoIP/index.js'
import { SignalingBridge } from '../../lib/VoIP/signaling.js'
import { makeHarness } from './helpers/net.js'

const fakeEngine = () => {
	const log = []
	return new Proxy({ log }, {
		get: (t, k) => (k === 'log' ? log : (...a) => { log.push([k, ...a]); return 'ok' })
	})
}

test('ActiveCall forwards reactions, hand, video and waiting room to the engine', () => {
	const eng = fakeEngine()
	const call = new ActiveCall('C1', eng, 0)
	call.sendReaction('🔥')
	call.raiseHand()
	call.requestVideoUpgrade()
	call.setVideoMute(true)
	call.muteParticipant('1@lid')
	call.removeParticipant('2@lid')
	call.admit('3@lid')
	call.deny('4@lid')
	call.admitAll()
	call.setWaitingRoom(false)
	assert.deepEqual(eng.log, [
		['sendReaction', '🔥'],
		['raiseHand', true],
		['requestVideoUpgrade'],
		['setCallVideoMute', true],
		['requestPeerMute', '1@lid'],
		['removeCallParticipant', '2@lid'],
		['waitingRoomAdmit', '3@lid'],
		['waitingRoomDeny', '4@lid'],
		['waitingRoomAdmitAll'],
		['waitingRoomToggleActiveCall', false]
	])
})

test('ActiveCall refuses controls after the call ended', () => {
	const call = new ActiveCall('C2', fakeEngine(), 0)
	call._ended = true
	assert.throws(() => call.sendReaction('x'), /already ended/)
})

test('VoipClient call link methods need connect() first', () => {
	const c = new VoipClient({ socket: {} })
	assert.throws(() => c.previewCallLink('tok'), /Not connected/)
	assert.throws(() => c.joinCallLink(), /Not connected/)
})

test('callGroup checks the 2..31 participant range before touching the engine', async () => {
	const c = new VoipClient({ socket: {} })
	c._engine = fakeEngine()
	c._signaling = {}
	c._sock = { authState: { creds: { me: { id: '1:1@s.whatsapp.net', lid: '9@lid' } } } }
	const members = n => ({ participants: Array.from({ length: n }, (_, i) => ({ id: `${100 + i}@lid` })) })
	await assert.rejects(c.callGroup('1@g.us', { metadata: members(1) }), /at least 2/)
	await assert.rejects(c.callGroup('1@g.us', { metadata: members(32) }), /at most 31/)
})

test('callGroup fills pnUserJids for LID members from the group metadata', async () => {
	const c = new VoipClient({ socket: {} })
	const eng = fakeEngine()
	c._engine = eng
	c._signaling = { resolveLid: async j => j, discoverPeerDevices: async l => [l + ':0'], ensureSessionsForPeers: async () => {} }
	c._sock = { authState: { creds: { me: { id: '1:1@s.whatsapp.net', lid: '9@lid' } } }, signalRepository: { lidMapping: { getPNForLID: async () => undefined } } }
	const metadata = { subject: 'g', participants: [
		{ id: '100@lid', phoneNumber: '62810@s.whatsapp.net' },
		{ id: '101@lid', phoneNumber: '62811@s.whatsapp.net' },
		{ id: '102@lid' }
	] }
	await c.callGroup('1@g.us', { metadata, durationMs: 0 })
	const [name, params] = eng.log.find(e => e[0] === 'startGroupCall')
	assert.equal(name, 'startGroupCall')
	assert.deepEqual(params.pnUserJids, ['62810@s.whatsapp.net', '62811@s.whatsapp.net'])
	assert.deepEqual(params.lidUserJids, ['100@lid', '101@lid', '102@lid'])
})

test('call-link stanzas go to the @call service address, not the bare word call', async () => {
	const sentNodes = []
	const sock = { generateMessageTag: () => 'T-1', sendNode: async n => { sentNodes.push(n) } }
	const bridge = new SignalingBridge({ sock })
	const node = { tag: 'link_join', attrs: { token: 'x', media: 'audio' } }
	await bridge._sendCallStanza('call', node, 'link_join', 'call', 'call')
	assert.equal(sentNodes[0].attrs.to, '@call')
	await bridge._sendCallStanza('123@lid', { tag: 'x', attrs: {} }, 'x', '123@lid', '123@lid')
	assert.equal(sentNodes[1].attrs.to, '123@lid')
})

test('joinLink returns an ActiveCall and learns the call id from the first call frame', async () => {
	const c = new VoipClient({ socket: {} })
	const eng = fakeEngine()
	c._engine = eng
	c._signaling = {}
	const call = await c.joinLink('TOKEN', { video: false, username: 'Bot' })
	assert.ok(call instanceof ActiveCall)
	assert.equal(call.callId, '')
	assert.equal(c._activeCall, call)
	assert.deepEqual(eng.log.find(e => e[0] === 'previewAndJoinCallLink'), ['previewAndJoinCallLink', 'TOKEN', false, 0, 'Bot'])
})

test('a waiting_room_update call stanza is acked with its own type', async () => {
	const h = await makeHarness()
	try {
		await h.settle(100)
		h.sent.length = 0
		const update = { tag: 'call', attrs: { from: '00AA@call', id: 'W1', t: '1' }, content: [{ tag: 'waiting_room_update', attrs: { 'call-id': 'C', 'call-creator': '1@lid' }, content: [] }] }
		const other = { tag: 'call', attrs: { from: '00AA@call', id: 'W2', t: '1' }, content: [{ tag: 'reminder', attrs: { type: 'link_creator_call_started', 'call-id': 'C' }, content: [] }] }
		h.sock.ws.emit('CB:call', update)
		h.sock.ws.emit('CB:call', other)
		await h.settle(150)
		const ack1 = h.sent.find(n => n.tag === 'ack' && n.attrs.id === 'W1')
		const ack2 = h.sent.find(n => n.tag === 'ack' && n.attrs.id === 'W2')
		assert.equal(ack1?.attrs.class, 'call')
		assert.equal(ack1?.attrs.type, 'waiting_room_update')
		assert.equal(ack2?.attrs.type, undefined)
	} finally {
		await h.close()
	}
})
