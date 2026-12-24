import { platform, release } from 'os'
import { proto } from '../../WAProto/index.js'
import type { BrowsersMap } from '../Types'

const PLATFORM_MAP = {
	aix: 'AIX',
	darwin: 'Mac OS',
	win32: 'Windows',
	android: 'Android',
	freebsd: 'FreeBSD',
	openbsd: 'OpenBSD',
	sunos: 'Solaris',
	linux: undefined,
	haiku: undefined,
	cygwin: undefined,
	netbsd: undefined
}

const DEFAULT_VERSIONS: Record<string, string> = {
	'Mac OS': '14.4.1',
	Windows: '10.0.22631',
	Ubuntu: '22.04.4',
	Android: '14.0.0'
}
const FALLBACK_TUPLE: [string, string, string] = ['Ubuntu', 'Chrome', '22.04.4']
const BROWSER_NAME = /^[A-Za-z][A-Za-z0-9 ._-]{0,31}$/
const BROWSER_VERSION = /^[0-9][0-9A-Za-z._+-]{0,63}$/

/**
 * Picks the identity from the OS the bot runs on. A browser name or OS version that looks wrong falls back to a
 * known-good value instead of being sent as is. On Termux (`android`) this yields an Android identity, which
 * makes the connection use the Android client path.
 */
export const appropriateBrowser = (
	browser: string,
	osPlatform: string = platform(),
	osRelease: string = release()
): [string, string, string] => {
	const os = PLATFORM_MAP[osPlatform as keyof typeof PLATFORM_MAP] || 'Ubuntu'
	const name = BROWSER_NAME.test(browser || '') ? browser : FALLBACK_TUPLE[1]
	const version = BROWSER_VERSION.test(osRelease || '') ? osRelease : DEFAULT_VERSIONS[os]
	return name && version ? [os, name, version] : [...FALLBACK_TUPLE]
}

export const Browsers: BrowsersMap = {
	ubuntu: browser => ['Ubuntu', browser, '22.04.4'],
	macOS: browser => ['Mac OS', browser, '14.4.1'],
	baileys: browser => ['Baileys', browser, '6.5.0'],
	windows: browser => ['Windows', browser, '10.0.22631'],
	android: browser => [browser, 'Android', ''],
	/** The appropriate browser based on your OS & release */
	appropriate: browser => appropriateBrowser(browser)
}

export const getPlatformId = (browser: string) => {
	const platformType = proto.DeviceProps.PlatformType[browser.toUpperCase() as any]
	return platformType ? platformType.toString() : '1' //chrome
}
