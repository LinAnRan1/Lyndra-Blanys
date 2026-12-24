import type { Readable } from 'stream'
export declare const VOICE_NOTE_MIMETYPE: string
export declare const isOggOpus: (buffer: Buffer) => boolean
export declare const convertToVoiceNote: (input: Buffer, options?: { ffmpegPath?: string; bitrate?: string }) => Promise<Buffer>
export declare const ensureVoiceNoteMedia: (
	media: Buffer | Readable | { url: string | URL } | { stream: Readable },
	context?: { logger?: any; options?: any; ffmpegPath?: string }
) => Promise<Buffer | Readable | { url: string | URL } | { stream: Readable }>
export declare const waveformFromFfmpeg: (input: Buffer, options?: { ffmpegPath?: string }) => Promise<Uint8Array>
