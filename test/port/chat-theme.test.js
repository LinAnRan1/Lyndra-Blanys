import test from 'node:test'
import assert from 'node:assert/strict'
import { CHAT_THEME_PRESETS, getChatThemeExamples, isChatThemeExample, prepareChatThemeMessages } from '../../lib/Utils/index.js'

test('preset list matches the WhatsApp theme ids', () => {
	assert.equal(CHAT_THEME_PRESETS['pink-tonal'], 'Pink@Tonal')
	assert.equal(CHAT_THEME_PRESETS['pearl-indigo-minimal'], 'Pearl-Indigo@Minimal')
	assert.equal(CHAT_THEME_PRESETS['pink-minimal'], undefined)
	assert.equal(Object.keys(CHAT_THEME_PRESETS).length, 49)
	assert.equal(Object.keys(getChatThemeExamples().themes).length, 49 + 86)
	assert.ok(isChatThemeExample('example')); assert.ok(isChatThemeExample('contoh')); assert.ok(!isChatThemeExample('pink'))
	assert.equal(getChatThemeExamples().usage.length, 7)
})

const setting = m => m.protocolMessage.chatThemeSetting

test('a preset, a bubble and a color become one ChatThemeSetting each', async () => {
	const [preset] = await prepareChatThemeMessages({ theme: 'pink' })
	assert.equal(setting(preset).colorSchemeId, 'Pink'); assert.ok(setting(preset).defaultWallpaper)
	const [bubble] = await prepareChatThemeMessages({ bubble: 'royal-blue-tonal' })
	assert.equal(setting(bubble).colorSchemeId, 'Royal-Blue@Tonal')
	const [color] = await prepareChatThemeMessages('#112233')
	assert.equal(setting(color).solidColor.backgroundLightArgb, 0xff112233)
	const two = await prepareChatThemeMessages({ theme: 'pink', bubble: 'royal-blue' })
	assert.equal(two.length, 2)
	const [reset] = await prepareChatThemeMessages({ reset: true })
	assert.equal(setting(reset).clearTheme, true)
})

test('bad input is rejected', async () => {
	await assert.rejects(prepareChatThemeMessages({ bubble: 'nope' }), /unknown/)
	await assert.rejects(prepareChatThemeMessages({ reset: true, bubble: 'pink' }), /exactly one/)
	await assert.rejects(prepareChatThemeMessages({ color: 'zzz' }), /#RRGGBB/)
	await assert.rejects(prepareChatThemeMessages({}), /needs exactly one/)
})

test('official animated wallpapers go out by id with an optional dim level', async () => {
	for (const [name, id] of [['gradient', 'gradient'], ['iridescent', 'iridescent'], ['aurora', 'aurora'], ['lava-lamp', 'lavaLamp'], ['lavaLamp', 'lavaLamp']]) {
		const [m] = await prepareChatThemeMessages({ animatedWallpaper: name, dimLevel: 0.2 })
		assert.equal(setting(m).animatedWallpaper.animatedWallpaperId, id)
		assert.ok(Math.abs(setting(m).animatedWallpaper.dimLevel - 0.2) < 1e-6)
	}
	const [withBubble] = await prepareChatThemeMessages({ animatedWallpaper: 'aurora', bubble: 'pink' })
	assert.equal(setting(withBubble).colorSchemeId, 'Pink'); assert.equal(setting(withBubble).animatedWallpaper.dimLevel ?? 0, 0)
	const [byString] = await prepareChatThemeMessages('aurora')
	assert.equal(setting(byString).animatedWallpaper.animatedWallpaperId, 'aurora')
	assert.deepEqual(Object.keys(getChatThemeExamples().animatedWallpapers), ['gradient', 'iridescent', 'aurora', 'lava-lamp'])
	await assert.rejects(prepareChatThemeMessages({ animatedWallpaper: 'nope' }), /animatedWallpaper must be/)
	await assert.rejects(prepareChatThemeMessages({ animatedWallpaper: 'aurora', dimLevel: 2 }), /0 to 1/)
	await assert.rejects(prepareChatThemeMessages({ theme: 'pink', animatedWallpaper: 'aurora' }), /cannot be combined/)
})

import { CHAT_STOCK_WALLPAPER_PRESETS } from '../../lib/Utils/index.js'

test('official stock wallpapers are sent by id, nothing is uploaded', async () => {
	const ids = Object.values(CHAT_STOCK_WALLPAPER_PRESETS)
	assert.equal(ids.length, 86)
	for (const id of ids) {
		const [m] = await prepareChatThemeMessages({ theme: id })
		assert.equal(setting(m).stockImage.stockImageId, id)
	}
	const [short] = await prepareChatThemeMessages({ theme: 'wallpaper_bloom', dimLevel: 0.5, bubble: 'pink' })
	assert.equal(setting(short).stockImage.stockImageId, 'wallpaper_bloom_001'); assert.equal(setting(short).stockImage.dimLevel, 0.5); assert.equal(setting(short).colorSchemeId, 'Pink')
	await assert.rejects(prepareChatThemeMessages({ theme: 'wallpaper_bloom', dimLevel: -1 }), /0 to 1/)
	assert.ok(Object.keys(getChatThemeExamples().themes).includes('wallpaper-00012'))
})
