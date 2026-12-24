import type { proto } from '../../WAProto/index.js'
import type { MediaDownloadOptions } from '../Types/index.js'
export interface AudioStickerParts {
	sticker: proto.Message.IStickerMessage
	audio: proto.Message.IAudioMessage
	seconds?: number
	mimetype?: string
	animated: boolean
}
export declare const getAudioSticker: (message: proto.IWebMessageInfo | proto.IMessage | null | undefined) => AudioStickerParts | null
export declare const isAudioSticker: (message: proto.IWebMessageInfo | proto.IMessage | null | undefined) => boolean
export declare const downloadAudioSticker: (
	message: proto.IWebMessageInfo | proto.IMessage,
	options?: MediaDownloadOptions
) => Promise<{ sticker: Buffer; audio: Buffer }>
export type AudioStickerContent = {
	sticker?: import('../Types/index.js').WAMediaUpload
	image?: import('../Types/index.js').WAMediaUpload | string | URL
	video?: import('../Types/index.js').WAMediaUpload | string | URL
	audio?: import('../Types/index.js').WAMediaUpload | string | URL
	audioUrl?: string | URL
	seconds?: number
	mimetype?: string
	stickerOptions?: Record<string, any>
	audioOptions?: Record<string, any>
}
/** picture (sticker | image | video) + sound (audio | audioUrl) -> audioStickerMessage; converts to webp and ogg/opus when needed */
export declare const prepareAudioStickerMessage: (content: AudioStickerContent, options?: Record<string, any>) => Promise<proto.IMessage>
