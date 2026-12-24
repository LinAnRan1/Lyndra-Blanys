import type { ViewOnceContent, ViewOnceExtractor } from './view-once.js'
export type ViewOnceCacheOptions = {
	/** how long a captured view-once is kept, ms (default 1 hour) */
	ttl?: number
	/** most view-once items kept (default 50) */
	maxEntries?: number
	/** when the server sends only an empty placeholder, ask the phone to send the message again (default true) */
	placeholderResend?: boolean
	/** how long `readViewOnce` waits for that resend, ms (default 15000) */
	resendTimeoutMs?: number
	/** log in with an Android user agent without changing `browser` (login only, never pairing; default true while viewOnceCache is on) */
	spoofAndroid?: boolean
	/** when the media cannot be downloaded, still save the small preview picture (default true) */
	thumbnailFallback?: boolean
	/** last resort when a reply cannot be matched by id or hash: the newest saved item of the same kind in that chat (default false, can pick the wrong one) */
	recentFallback?: boolean
	/** step-by-step trace of the resend path: 'resend-requested' | 'resend-failed' | 'resend-answer' | 'resend-timeout' */
	onDebug?: (event: string, data: Record<string, unknown>) => void
	/** called after a view-once is saved */
	onCache?: (message: any, content: ViewOnceContent) => void
	/** called when the server only sent an empty placeholder for a view-once */
	onStub?: (message: any) => void
	download?: (media: any, type: string) => Promise<AsyncIterable<Uint8Array>>
}
export type ViewOnceRef = string | { id?: string; chat?: string; key?: { id?: string; remoteJid?: string }; quoted?: any; stanzaId?: string; contextInfo?: any; msg?: any }
export declare const viewOnceIdOf: (ref: ViewOnceRef | null | undefined) => string | null
export type ViewOnceSocketMethods = {
	viewOnce: ViewOnceExtractor
	readViewOnce: (ref: ViewOnceRef, chat?: string) => Promise<ViewOnceContent & { cachedAt: number }>
	sendRvo: (jid: string, ref: ViewOnceRef, options?: { chat?: string; quoted?: any; [key: string]: any }) => Promise<any>
	/** `sock.rvo(m)`: read the view-once `m` replies to and send it back to the same chat (quoting `m`); `options.to` sends it elsewhere */
	/** counters since the socket started plus which identity the last login used */
	/** same as `sendRvo` (lowercase spelling) */
	sendrvo: ViewOnceSocketMethods['sendRvo']
	rvoInfo: () => {
		/** false when `viewOnceCache` is not set (the other counters are then missing) */
		enabled: boolean
		loginAs: 'android' | 'web' | 'unknown'
		placeholderResend: boolean
		cached: number
		captured: number
		stubs: number
		resendRequested: number
		resendAnswered: number
		failed: number
		lastStubAt: number | null
		lastCapturedAt: number | null
	}
	rvo: (ref: ViewOnceRef, options?: { to?: string; chat?: string; quoted?: any; [key: string]: any }) => Promise<any>
}
export declare const bindViewOnce: <T extends { ev: any }>(
	sock: T,
	config?: { viewOnceCache?: boolean | ViewOnceCacheOptions }
) => (T & ViewOnceSocketMethods) | undefined
