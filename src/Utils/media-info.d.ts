import type { proto } from '../../WAProto/index.js'
export interface MediaInfo {
	type: 'imageMessage' | 'videoMessage' | 'audioMessage' | 'documentMessage' | 'stickerMessage' | 'ptvMessage' | 'lottieStickerMessage' | 'stickerPackMessage'
	mediaType: string
	/** wrappers the media was nested in, outermost first, e.g. ['viewOnceMessageV2'] */
	wrappers: string[]
	viewOnce: boolean
	url?: string
	directPath?: string
	mediaKey?: Buffer
	mediaKeyBase64?: string
	fileSha256?: Buffer
	fileEncSha256?: Buffer
	fileLength?: number
	mimetype?: string
	seconds?: number
	ptt?: boolean
	gifPlayback?: boolean
	caption?: string
	fileName?: string
	/** true when a mediaKey and a url/directPath are present, i.e. the media can be downloaded */
	hasKey: boolean
	/** for a sticker that carries a sound: where to download the sound */
	audioSticker: {
		url?: string
		directPath?: string
		mediaKey?: Buffer
		mediaKeyBase64?: string
		fileSha256?: Buffer
		fileEncSha256?: Buffer
		fileLength?: number
		mimetype?: string
		seconds?: number
		hasKey: boolean
	} | null
	content: proto.IMessage
	media: any
}
export declare const getMediaInfo: (message: proto.IWebMessageInfo | proto.IMessage | null | undefined, options?: { quoted?: boolean }) => MediaInfo | null
