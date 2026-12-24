import test from 'node:test'
import assert from 'node:assert/strict'
import { getViewOnce, isViewOnceStub, downloadViewOnce } from '../../lib/Utils/index.js'

const img = { url: 'https://mmg.whatsapp.net/i.enc', directPath: '/v/i.enc', mediaKey: Buffer.alloc(32, 1), mimetype: 'image/jpeg', caption: 'c' }

test('view-once photo is found through every wrapper', () => {
	for (const wrap of ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension']) {
		const found = getViewOnce({ message: { [wrap]: { message: { imageMessage: img } } } })
		assert.equal(found.type, 'image'); assert.equal(found.viewOnce, true); assert.equal(found.media.caption, 'c')
	}
	const nested = getViewOnce({ ephemeralMessage: { message: { viewOnceMessageV2: { message: { videoMessage: { ...img, mimetype: 'video/mp4' } } } } } })
	assert.equal(nested.type, 'video'); assert.equal(nested.viewOnce, true)
})

test('plain media is not flagged as view-once, flag on the media itself is', () => {
	assert.equal(getViewOnce({ imageMessage: img }).viewOnce, false)
	assert.equal(getViewOnce({ audioMessage: { ...img, viewOnce: true } }).viewOnce, true)
	assert.equal(getViewOnce({ conversation: 'hi' }), null)
})

test('a stub-only view-once is detected and explained', async () => {
	const stub = { key: { id: 'A' }, messageStubType: 2 }
	assert.equal(isViewOnceStub(stub), true)
	assert.equal(isViewOnceStub({ key: { id: 'A' }, message: { conversation: 'x' }, messageStubType: 2 }), false)
	await assert.rejects(downloadViewOnce(stub), /Android/)
	await assert.rejects(downloadViewOnce({ message: { conversation: 'x' } }), /no photo/)
})

import { ViewOnceExtractor } from '../../lib/Utils/index.js'

const fakeDownload = async () => (async function* () { yield Buffer.from('abc'); yield Buffer.from('def') })()
const voMsg = (id, extra = {}) => ({ key: { remoteJid: 'g@g.us', id, participant: '1@lid', ...extra }, message: { viewOnceMessageV2: { message: { imageMessage: { ...img, caption: 'rahasia' } } } } })

test('extractor remembers view-once content so it can be read after it was opened', async () => {
	const x = new ViewOnceExtractor({ download: fakeDownload })
	const got = await x.cacheIncoming(voMsg('A'))
	assert.equal(got.mediaType, 'image'); assert.equal(got.buffer.toString(), 'abcdef'); assert.equal(got.caption, 'rahasia'); assert.equal(got.sender, '1@lid')
	assert.equal(x.size, 1)
	const again = await new ViewOnceExtractor({ download: async () => { throw new Error('gone') } }).extract(voMsg('A')).catch(e => e.message)
	assert.equal(again, 'gone', 'without the cache it has to download, which fails once the file is gone')
	assert.equal((await x.extract(voMsg('A'))).buffer.toString(), 'abcdef', 'the cache answers without downloading')
})

test('extractor ignores plain and own messages and handles text view-once', async () => {
	const x = new ViewOnceExtractor({ download: fakeDownload })
	assert.equal(await x.cacheIncoming({ key: { id: 'P' }, message: { imageMessage: img } }), null)
	assert.equal(await x.cacheIncoming(voMsg('B', { fromMe: true })), null)
	await assert.rejects(x.extract({ key: { id: 'P' }, message: { conversation: 'hi' } }), /not view-once/)
	const text = await x.cacheIncoming({ key: { remoteJid: 'c', id: 'T' }, message: { viewOnceMessage: { message: { extendedTextMessage: { text: 'halo' } } } } })
	assert.deepEqual([text.mediaType, text.text], ['text', 'halo'])
})

test('extractor entries expire and the cache is capped', async () => {
	const x = new ViewOnceExtractor({ download: fakeDownload, ttl: 0, maxEntries: 2 })
	await x.cacheIncoming(voMsg('E')); assert.equal(x.get(voMsg('E')), null, 'ttl 0 expires at once')
	const y = new ViewOnceExtractor({ download: fakeDownload, maxEntries: 2 })
	for (const id of ['1', '2', '3']) await y.cacheIncoming(voMsg(id))
	assert.equal(y.size, 2); assert.equal(y.get(voMsg('1')), null); assert.ok(y.get(voMsg('3')))
	y.clear(); assert.equal(y.size, 0)
})
