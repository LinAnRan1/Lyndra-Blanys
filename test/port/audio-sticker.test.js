import test from 'node:test'
import assert from 'node:assert/strict'
import { getAudioSticker, isAudioSticker, getMediaInfo, normalizeMessageContent } from '../../lib/Utils/index.js'

const raw = {
	audioStickerMessage: {
		message: {
			stickerMessage: {
				url: 'https://mmg.whatsapp.net/s.enc',
				directPath: '/v/s.enc',
				mediaKey: Buffer.alloc(32, 1),
				mimetype: 'image/webp',
				isAnimated: true,
				audioMessage: {
					url: 'https://mmg.whatsapp.net/a.enc',
					directPath: '/v/a.enc',
					mediaKey: Buffer.alloc(32, 2),
					mimetype: 'audio/ogg; codecs=opus',
					seconds: 3
				}
			}
		}
	}
}

test('audio sticker is recognised through its wrapper', () => {
	assert.equal(isAudioSticker(raw), true)
	assert.equal(isAudioSticker({ message: raw }), true)
	assert.equal(isAudioSticker({ conversation: 'hi' }), false)
	const parts = getAudioSticker({ message: raw })
	assert.equal(parts.seconds, 3)
	assert.equal(parts.animated, true)
	assert.equal(parts.audio.directPath, '/v/a.enc')
})

test('normalizeMessageContent opens the wrapper to the sticker', () => {
	assert.ok(normalizeMessageContent(raw).stickerMessage)
})

test('getMediaInfo describes the sticker and its sound', () => {
	const info = getMediaInfo({ message: raw })
	assert.equal(info.type, 'stickerMessage')
	assert.equal(info.audioSticker.hasKey, true)
	assert.equal(info.audioSticker.seconds, 3)
	assert.equal(info.audioSticker.directPath, '/v/a.enc')
})
