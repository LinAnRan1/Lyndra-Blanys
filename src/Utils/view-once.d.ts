import type { proto } from '../../WAProto/index.js'
import type { MediaDownloadOptions } from '../Types/index.js'
export interface ViewOnceInfo {
	type: 'image' | 'video' | 'audio'
	media: proto.Message.IImageMessage | proto.Message.IVideoMessage | proto.Message.IAudioMessage
	content: proto.IMessage
	viewOnce: boolean
	ptv?: boolean
}
export declare const isViewOnceStub: (message: proto.IWebMessageInfo | null | undefined) => boolean
export declare const getViewOnce: (message: proto.IWebMessageInfo | proto.IMessage | null | undefined) => ViewOnceInfo | null
export declare const downloadViewOnce: (
	message: proto.IWebMessageInfo | proto.IMessage,
	options?: MediaDownloadOptions
) => Promise<{ buffer: Buffer; type: 'image' | 'video' | 'audio'; mimetype?: string; caption?: string; ptt?: boolean; viewOnce: boolean }>
export interface ViewOnceContent {
	mediaType: 'image' | 'video' | 'audio' | 'text'
	text?: string
	buffer?: Buffer
	mimetype?: string
	caption?: string
	ptt?: boolean
	sender: string | null
	chat: string | null
	/** hex sha256 of the media and sha1 of its thumbnail, used to match a quoted preview back to the saved copy */
	sha?: string
	thumbHash?: string
	ptv?: boolean
	/** the full media could not be downloaded: `buffer` is only the small preview picture */
	thumbnailOnly?: boolean
	originalType?: 'image' | 'video' | 'audio'
	error?: string
}
export declare const mediaIdentityOf: (message: any) => { sha: string; thumbHash: string; kind?: string }
export declare class ViewOnceExtractor {
	constructor(options?: {
		ttl?: number
		maxEntries?: number
		download?: (media: any, type: string) => Promise<AsyncIterable<Uint8Array>>
		/** refresh an expired media URL (a socket's `updateMediaMessage`), tried once when the first download fails */
		reupload?: (message: any) => Promise<any>
		/** when the download fails, return the preview picture instead of an error (default true) */
		thumbnailFallback?: boolean
	})
	isViewOnce(message: proto.IWebMessageInfo | proto.IMessage | null | undefined): boolean
	cacheIncoming(message: proto.IWebMessageInfo): Promise<ViewOnceContent | null>
	get(message: proto.IWebMessageInfo): (ViewOnceContent & { cachedAt: number }) | null
	extract(message: proto.IWebMessageInfo | proto.IMessage): Promise<ViewOnceContent>
	find(predicate: (entry: ViewOnceContent & { cachedAt: number }) => boolean): (ViewOnceContent & { cachedAt: number }) | null
	prune(): void
	clear(): void
	readonly size: number
}
export { ViewOnceExtractor as ExtracViewOnceMessageTYPE }
