import { Boom } from '@hapi/boom'
import { randomBytes } from 'crypto'
import { promises as fs } from 'fs'
import { type Transform } from 'stream'
import { proto } from '../../WAProto/index.js'
import {
	CALL_AUDIO_PREFIX,
	CALL_VIDEO_PREFIX,
	MEDIA_KEYS,
	type MediaType,
	URL_REGEX,
	WA_DEFAULT_EPHEMERAL
} from '../Defaults'
import type {
	AnyMediaMessageContent,
	AnyMessageContent,
	DownloadableMessage,
	MessageContentGenerationOptions,
	MessageGenerationOptions,
	MessageGenerationOptionsFromContent,
	MessageUserReceipt,
	MessageWithContextInfo,
	StickerPackContent,
	WAMediaUpload,
	WAMessage,
	WAMessageContent,
	WAMessageKey,
	WATextMessage
} from '../Types'
import { WAMessageStatus, WAProto } from '../Types'
import { isJidGroup, isJidNewsletter, isJidStatusBroadcast, jidNormalizedUser } from '../WABinary'
import { sha256 } from './crypto'
import { generateMessageIDV2, getKeyAuthor, unixTimestampSeconds } from './generics'
import { ensureVoiceNoteMedia, VOICE_NOTE_MIMETYPE } from './voice-note.js'
import type { ILogger } from './logger'
import {
	downloadContentFromMessage,
	encryptedStream,
	generateThumbnail,
	getAudioDuration,
	getAudioWaveform,
	getRawMediaUploadData,
	type MediaDownloadOptions
} from './messages-media'
import { shouldIncludeReportingToken } from './reporting-utils'
import { applyPostContent, buildExtraContent, buildLeadContent, prepareLinkThumbnail } from './messages-extra.js'
import { buildSocialPreview } from './link-preview-metadata.js'
import { normalizeStickers } from './status-stickers.js'


type ExtractByKey<T, K extends PropertyKey> = T extends Record<K, any> ? T : never
type RequireKey<T, K extends keyof T> = T & {
	[P in K]-?: Exclude<T[P], null | undefined>
}

type WithKey<T, K extends PropertyKey> = T extends unknown ? (K extends keyof T ? RequireKey<T, K> : never) : never

type MediaUploadData = {
	media: WAMediaUpload
	caption?: string
	ptt?: boolean
	ptv?: boolean
	seconds?: number
	gifPlayback?: boolean
	fileName?: string
	jpegThumbnail?: string
	mimetype?: string
	width?: number
	height?: number
	waveform?: Uint8Array
	backgroundArgb?: number
}

const MIMETYPE_MAP: { [T in MediaType]?: string } = {
	image: 'image/jpeg',
	video: 'video/mp4',
	document: 'application/pdf',
	audio: 'audio/ogg; codecs=opus',
	sticker: 'image/webp',
	'product-catalog-image': 'image/jpeg'
}

const MessageTypeProto = {
	image: WAProto.Message.ImageMessage,
	video: WAProto.Message.VideoMessage,
	audio: WAProto.Message.AudioMessage,
	sticker: WAProto.Message.StickerMessage,
	document: WAProto.Message.DocumentMessage
} as const

/**
 * Uses a regex to test whether the string contains a URL, and returns the URL if it does.
 * @param text eg. hello https://google.com
 * @returns the URL, eg. https://google.com
 */
export const extractUrlFromText = (text: string) => text.match(URL_REGEX)?.[0]

export const generateLinkPreviewIfRequired = async (
	text: string,
	getUrlInfo: MessageGenerationOptions['getUrlInfo'],
	logger: MessageGenerationOptions['logger']
) => {
	const url = extractUrlFromText(text)
	if (!!getUrlInfo && url) {
		try {
			const urlInfo = await getUrlInfo(url)
			return urlInfo
		} catch (error: any) {
			// ignore if fails
			logger?.warn({ trace: error.stack }, 'url generation failed')
		}
	}
}

const assertColor = async (color: any) => {
	if (typeof color === 'number') {
		return color >= 0 ? color : 0xffffffff + Number(color) + 1
	}

	let hex = String(color).trim().replace('#', '')
	if (hex.length <= 6) {
		hex = 'FF' + hex.padStart(6, '0')
	}

	return parseInt(hex, 16)
}

export const prepareWAMessageMedia = async (
	message: AnyMediaMessageContent,
	options: MessageContentGenerationOptions
) => {
	const logger = options.logger

	let mediaType: (typeof MEDIA_KEYS)[number] | undefined
	for (const key of MEDIA_KEYS) {
		if (key in message) {
			mediaType = key
		}
	}

	if (!mediaType) {
		throw new Boom('Invalid media type', { statusCode: 400 })
	}

	const uploadData: MediaUploadData = {
		...message,
		media: (message as any)[mediaType]
	}
	delete (uploadData as any)[mediaType]

	const annotations = (uploadData as any).statusStickers ?? (uploadData as any).interactiveAnnotations
	delete (uploadData as any).statusStickers
	if (annotations) {
		if (mediaType !== 'image' && mediaType !== 'video') {
			throw new Boom('status stickers only ride on an image or a video', { statusCode: 400 })
		}
		;(uploadData as any).interactiveAnnotations = normalizeStickers(annotations)
	}
	// check if cacheable + generate cache key
	const cacheableKey =
		typeof uploadData.media === 'object' &&
		'url' in uploadData.media &&
		!!uploadData.media.url &&
		!!options.mediaCache &&
		mediaType + ':' + uploadData.media.url.toString()

	if (mediaType === 'document' && !uploadData.fileName) {
		uploadData.fileName = 'file'
	}

	if (mediaType === 'audio' && uploadData.ptt === true && (uploadData as any).convertVoiceNote !== false) {
		const before = uploadData.media
		uploadData.media = (await ensureVoiceNoteMedia(before as any, { logger, options: options.options })) as any
		if (uploadData.media !== before) {
			uploadData.mimetype = VOICE_NOTE_MIMETYPE
		}
	}
	delete (uploadData as any).convertVoiceNote

	if (!uploadData.mimetype) {
		uploadData.mimetype = MIMETYPE_MAP[mediaType]
	}

	if (cacheableKey) {
		const mediaBuff = await options.mediaCache!.get<Buffer>(cacheableKey)
		if (mediaBuff) {
			logger?.debug({ cacheableKey }, 'got media cache hit')

			const obj = proto.Message.decode(mediaBuff)
			const key = `${mediaType}Message`

			Object.assign(obj[key as keyof proto.Message]!, { ...uploadData, media: undefined })

			return obj
		}
	}

	const isNewsletter = !!options.jid && isJidNewsletter(options.jid)
	if (isNewsletter) {
		logger?.info({ key: cacheableKey }, 'Preparing raw media for newsletter')
		const { filePath, fileSha256, fileLength } = await getRawMediaUploadData(
			uploadData.media,
			options.mediaTypeOverride || mediaType,
			logger
		)

		const fileSha256B64 = fileSha256.toString('base64')
		const { mediaUrl, directPath } = await options.upload(filePath, {
			fileEncSha256B64: fileSha256B64,
			mediaType: (mediaType === 'audio' && (uploadData as any).ptt ? 'ptt' : mediaType) as typeof mediaType,
			timeoutMs: options.mediaUploadTimeoutMs,
			newsletter: true
		})

		await fs.unlink(filePath)

		const obj = WAProto.Message.fromObject({
			// todo: add more support here
			[`${mediaType}Message`]: (MessageTypeProto as any)[mediaType].fromObject({
				url: mediaUrl,
				directPath,
				fileSha256,
				fileLength,
				...uploadData,
				media: undefined
			})
		})

		if (uploadData.ptv) {
			obj.ptvMessage = obj.videoMessage
			delete obj.videoMessage
		}

		if (obj.stickerMessage) {
			obj.stickerMessage.stickerSentTs = Date.now()
		}

		if (cacheableKey) {
			logger?.debug({ cacheableKey }, 'set cache')
			await options.mediaCache!.set(cacheableKey, WAProto.Message.encode(obj).finish())
		}

		return obj
	}

	const requiresDurationComputation = mediaType === 'audio' && typeof uploadData.seconds === 'undefined'
	const requiresThumbnailComputation =
		(mediaType === 'image' || mediaType === 'video') && typeof uploadData['jpegThumbnail'] === 'undefined'
	// a video also needs its size and length, even when the caller already gave a thumbnail
	const requiresVideoMetadataComputation =
		mediaType === 'video' && (uploadData.width == null || uploadData.height == null || uploadData.seconds == null)
	const requiresWaveformProcessing =
		mediaType === 'audio' && uploadData.ptt === true && typeof uploadData.waveform === 'undefined'
	const requiresAudioBackground = options.backgroundColor != null && mediaType === 'audio' && uploadData.ptt === true
	const requiresOriginalForSomeProcessing =
		requiresDurationComputation || requiresThumbnailComputation || requiresVideoMetadataComputation
	const { mediaKey, encFilePath, originalFilePath, fileEncSha256, fileSha256, fileLength } = await encryptedStream(
		uploadData.media,
		options.mediaTypeOverride || mediaType,
		{
			logger,
			saveOriginalFileIfRequired: requiresOriginalForSomeProcessing,
			opts: options.options
		}
	)

	const fileEncSha256B64 = fileEncSha256.toString('base64')
	const [{ mediaUrl, directPath }] = await Promise.all([
		(async () => {
			const result = await options.upload(encFilePath, {
				fileEncSha256B64,
				mediaType,
				timeoutMs: options.mediaUploadTimeoutMs
			})
			logger?.debug({ mediaType, cacheableKey }, 'uploaded media')
			return result
		})(),
		(async () => {
			if (requiresAudioBackground) {
				// set before the slow passes so a failed waveform/duration pass cannot take the colour with it
				uploadData.backgroundArgb = await assertColor(options.backgroundColor)
				logger?.debug('computed backgroundColor audio status')
			}

			try {
				if (requiresThumbnailComputation || requiresVideoMetadataComputation) {
					const { thumbnail, originalImageDimensions, duration } = await generateThumbnail(
						originalFilePath!,
						mediaType as 'image' | 'video',
						options
					)
					if (requiresThumbnailComputation && thumbnail) {
						uploadData.jpegThumbnail = thumbnail
					}

					if (originalImageDimensions) {
						uploadData.width ??= originalImageDimensions.width
						uploadData.height ??= originalImageDimensions.height
						logger?.debug('set dimensions')
					}

					if (uploadData.seconds == null && typeof duration === 'number') {
						uploadData.seconds = Math.round(duration)
					}

					logger?.debug('generated thumbnail')
				}

				if (requiresDurationComputation) {
					uploadData.seconds = await getAudioDuration(originalFilePath!)
					logger?.debug('computed audio duration')
				}

				if (requiresWaveformProcessing) {
					uploadData.waveform = await getAudioWaveform(originalFilePath!, logger)
					logger?.debug('processed waveform')
				}

			} catch (error) {
				logger?.warn({ trace: (error as any).stack }, 'failed to obtain extra info')
			}
		})()
	]).finally(async () => {
		try {
			await fs.unlink(encFilePath)
			if (originalFilePath) {
				await fs.unlink(originalFilePath)
			}

			logger?.debug('removed tmp files')
		} catch (error) {
			logger?.warn('failed to remove tmp file')
		}
	})

	const obj = WAProto.Message.fromObject({
		[`${mediaType}Message`]: MessageTypeProto[mediaType as keyof typeof MessageTypeProto].fromObject({
			url: mediaUrl,
			directPath,
			mediaKey,
			fileEncSha256,
			fileSha256,
			fileLength,
			mediaKeyTimestamp: unixTimestampSeconds(),
			...uploadData,
			media: undefined
		} as any)
	})

	if (uploadData.ptv) {
		obj.ptvMessage = obj.videoMessage
		delete obj.videoMessage
	}

	if (cacheableKey) {
		logger?.debug({ cacheableKey }, 'set cache')
		await options.mediaCache!.set(cacheableKey, WAProto.Message.encode(obj).finish())
	}

	return obj
}

export const prepareDisappearingMessageSettingContent = (ephemeralExpiration?: number) => {
	ephemeralExpiration = ephemeralExpiration || 0
	const content: WAMessageContent = {
		ephemeralMessage: {
			message: {
				protocolMessage: {
					type: WAProto.Message.ProtocolMessage.Type.EPHEMERAL_SETTING,
					ephemeralExpiration
				}
			}
		}
	}
	return WAProto.Message.fromObject(content)
}

/**
 * Generate forwarded message content like WA does
 * @param message the message to forward
 * @param options.forceForward will show the message as forwarded even if it is from you
 */
export const generateForwardMessageContent = (message: WAMessage, forceForward?: boolean) => {
	let content = message.message
	if (!content) {
		throw new Boom('no content in message', { statusCode: 400 })
	}

	// hacky copy
	content = normalizeMessageContent(content)
	content = proto.Message.decode(proto.Message.encode(content!).finish())

	let key = Object.keys(content)[0] as keyof proto.IMessage

	let score = (content?.[key] as { contextInfo: proto.IContextInfo })?.contextInfo?.forwardingScore || 0
	score += message.key.fromMe && !forceForward ? 0 : 1
	if (key === 'conversation') {
		content.extendedTextMessage = { text: content[key] }
		delete content.conversation

		key = 'extendedTextMessage'
	}

	const key_ = content?.[key] as { contextInfo: proto.IContextInfo }
	if (score > 0) {
		key_.contextInfo = { forwardingScore: score, isForwarded: true }
	} else {
		key_.contextInfo = {}
	}

	return content
}

export const hasNonNullishProperty = <K extends PropertyKey>(
	message: AnyMessageContent,
	key: K
): message is ExtractByKey<AnyMessageContent, K> => {
	return (
		typeof message === 'object' &&
		message !== null &&
		key in message &&
		(message as any)[key] !== null &&
		(message as any)[key] !== undefined
	)
}

export function hasOptionalProperty<T, K extends PropertyKey>(obj: T, key: K): obj is WithKey<T, K> {
	return typeof obj === 'object' && obj !== null && key in obj && (obj as any)[key] !== null
}

export const generateWAMessageContent = async (
	message: AnyMessageContent,
	options: MessageContentGenerationOptions
) => {
	let m: WAMessageContent = {}
	if ((message as any)?.raw != null) {
		const rawContent = message as any
		delete rawContent.raw
		return rawContent as proto.Message
	}

	const extraHelpers = { prepareWAMessageMedia, getContentType }
	if (hasNonNullishProperty(message, 'stickers' as any) && !hasNonNullishProperty(message, 'stickerPack' as any)) {
		const input = message as any
		message = {
			...input,
			stickerPack: {
				name: input.name ?? '📦 Sticker Pack',
				publisher: input.publisher ?? 'Lyndrā-Blanys',
				description: input.description ?? '',
				cover: input.cover,
				stickers: input.stickers.map((item: any) =>
					item && typeof item === 'object' && 'data' in item
						? { sticker: item.data, emojis: item.emojis, accessibilityLabel: item.accessibilityLabel }
						: item
				)
			}
		} as AnyMessageContent
	}

	const lead = await buildLeadContent(message, options)
	const extraContent = lead?.m ?? (await buildExtraContent(message, options, extraHelpers))
	if (extraContent) {
		m = extraContent
	} else if (hasNonNullishProperty(message, 'text')) {
		const extContent = { text: message.text } as WATextMessage

		let urlInfo = message.linkPreview
		if (typeof urlInfo === 'undefined') {
			urlInfo = await generateLinkPreviewIfRequired(message.text, options.getUrlInfo, options.logger)
		}

		const richInfo = urlInfo as any
		if (richInfo?.image && !richInfo.highQualityThumbnail) {
			urlInfo = {
				...richInfo,
				...(await prepareLinkThumbnail(richInfo.image, options, {
					thumbnailWidth: richInfo.thumbnailWidth,
					upload: richInfo.large !== false
				}))
			}
		}

		if (urlInfo) {
			extContent.matchedText = urlInfo['matched-text']
			extContent.jpegThumbnail = urlInfo.jpegThumbnail
			extContent.description = urlInfo.description
			extContent.title = urlInfo.title
			extContent.previewType = (urlInfo as any).previewType ?? 0
			extContent.linkPreviewMetadata = (urlInfo as any).linkPreviewMetadata

			const img = urlInfo.highQualityThumbnail
			if (img) {
				extContent.thumbnailDirectPath = img.directPath
				extContent.mediaKey = img.mediaKey
				extContent.mediaKeyTimestamp = img.mediaKeyTimestamp
				extContent.thumbnailWidth = img.width
				extContent.thumbnailHeight = img.height
				extContent.thumbnailSha256 = img.fileSha256
				extContent.thumbnailEncSha256 = img.fileEncSha256
			}
		}

		if (options.backgroundColor != null) {
			extContent.backgroundArgb = await assertColor(options.backgroundColor)
		}

		if ((options as any).textColor != null) {
			extContent.textArgb = await assertColor((options as any).textColor)
		}

		if (options.font != null) {
			extContent.font = options.font
		}

		if ((message as any).socialPreview != null) {
			if (!extContent.matchedText) {
				options.logger?.warn?.(
					'socialPreview rides on a link preview and this message has no matched link, so nothing is attached to anything. ' +
						'no client reads these fields back out of a message you send, so socialPreview is for decoding what Meta sends, not for drawing your own card'
				)
			}

			Object.assign(extContent, buildSocialPreview((message as any).socialPreview))
		}

		m.extendedTextMessage = extContent
	} else if (hasNonNullishProperty(message, 'contacts')) {
		const contactLen = message.contacts.contacts.length
		if (!contactLen) {
			throw new Boom('require atleast 1 contact', { statusCode: 400 })
		}

		if (contactLen === 1) {
			m.contactMessage = WAProto.Message.ContactMessage.create(message.contacts.contacts[0])
		} else {
			m.contactsArrayMessage = WAProto.Message.ContactsArrayMessage.create(message.contacts)
		}
	} else if (hasNonNullishProperty(message, 'location')) {
		m.locationMessage = WAProto.Message.LocationMessage.create(message.location)
	} else if (hasNonNullishProperty(message, 'react')) {
		if (!message.react.senderTimestampMs) {
			message.react.senderTimestampMs = Date.now()
		}

		m.reactionMessage = WAProto.Message.ReactionMessage.create(message.react)
	} else if (hasNonNullishProperty(message, 'delete')) {
		m.protocolMessage = {
			key: message.delete,
			type: WAProto.Message.ProtocolMessage.Type.REVOKE
		}
	} else if (hasNonNullishProperty(message, 'forward')) {
		m = generateForwardMessageContent(message.forward, message.force)
	} else if (hasNonNullishProperty(message, 'disappearingMessagesInChat')) {
		const exp =
			typeof message.disappearingMessagesInChat === 'boolean'
				? message.disappearingMessagesInChat
					? WA_DEFAULT_EPHEMERAL
					: 0
				: message.disappearingMessagesInChat
		m = prepareDisappearingMessageSettingContent(exp)
	} else if (hasNonNullishProperty(message, 'groupInvite')) {
		m.groupInviteMessage = {}
		m.groupInviteMessage.inviteCode = message.groupInvite.inviteCode
		m.groupInviteMessage.inviteExpiration = message.groupInvite.inviteExpiration
		m.groupInviteMessage.caption = message.groupInvite.text

		m.groupInviteMessage.groupJid = message.groupInvite.jid
		m.groupInviteMessage.groupName = message.groupInvite.subject
		//TODO: use built-in interface and get disappearing mode info etc.
		//TODO: cache / use store!?
		if (options.getProfilePicUrl) {
			const pfpUrl = await options.getProfilePicUrl(message.groupInvite.jid, 'preview')
			if (pfpUrl) {
				const resp = await fetch(pfpUrl, { method: 'GET', dispatcher: options?.options?.dispatcher })
				if (resp.ok) {
					const buf = Buffer.from(await resp.arrayBuffer())
					m.groupInviteMessage.jpegThumbnail = buf
				}
			}
		}
	} else if (hasNonNullishProperty(message, 'pin')) {
		m.pinInChatMessage = {}
		m.messageContextInfo = {}

		m.pinInChatMessage.key = message.pin
		m.pinInChatMessage.type = message.type
		m.pinInChatMessage.senderTimestampMs = Date.now()

		m.messageContextInfo.messageAddOnDurationInSecs = message.type === 1 ? message.time ?? 86400 : 0
	} else if (hasNonNullishProperty(message, 'buttonReply')) {
		switch (message.type) {
			case 'template':
				m.templateButtonReplyMessage = {
					selectedDisplayText: message.buttonReply.displayText,
					selectedId: message.buttonReply.id,
					selectedIndex: message.buttonReply.index
				}
				break
			case 'plain':
				m.buttonsResponseMessage = {
					selectedButtonId: message.buttonReply.id,
					selectedDisplayText: message.buttonReply.displayText,
					type: proto.Message.ButtonsResponseMessage.Type.DISPLAY_TEXT
				}
				break
		}
	} else if (hasOptionalProperty(message, 'ptv') && message.ptv) {
		const { videoMessage } = await prepareWAMessageMedia({ video: message.video }, options)
		m.ptvMessage = videoMessage
	} else if (hasNonNullishProperty(message, 'product')) {
		const { imageMessage } = await prepareWAMessageMedia({ image: message.product.productImage }, options)
		m.productMessage = WAProto.Message.ProductMessage.create({
			...message,
			product: {
				...message.product,
				productImage: imageMessage
			}
		})
	} else if (hasNonNullishProperty(message, 'listReply')) {
		m.listResponseMessage = { ...message.listReply }
	} else if (hasNonNullishProperty(message, 'event')) {
		m.eventMessage = {}
		const startTime = Math.floor(message.event.startDate.getTime() / 1000)

		if (message.event.call && options.getCallLink) {
			const token = await options.getCallLink(message.event.call, { startTime })
			m.eventMessage.joinLink = (message.event.call === 'audio' ? CALL_AUDIO_PREFIX : CALL_VIDEO_PREFIX) + token
		}

		m.messageContextInfo = {
			// encKey
			messageSecret: message.event.messageSecret || randomBytes(32)
		}

		m.eventMessage.name = message.event.name
		m.eventMessage.description = message.event.description
		m.eventMessage.startTime = startTime
		m.eventMessage.endTime = message.event.endDate ? message.event.endDate.getTime() / 1000 : undefined
		m.eventMessage.isCanceled = message.event.isCancelled ?? false
		m.eventMessage.extraGuestsAllowed = message.event.extraGuestsAllowed
		m.eventMessage.isScheduleCall = message.event.isScheduleCall ?? false
		m.eventMessage.location = message.event.location
	} else if (hasNonNullishProperty(message, 'poll')) {
		message.poll.selectableCount ||= 0
		message.poll.toAnnouncementGroup ||= false

		if (!Array.isArray(message.poll.values)) {
			throw new Boom('Invalid poll values', { statusCode: 400 })
		}

		if (message.poll.selectableCount < 0 || message.poll.selectableCount > message.poll.values.length) {
			throw new Boom(`poll.selectableCount in poll should be >= 0 and <= ${message.poll.values.length}`, {
				statusCode: 400
			})
		}

		m.messageContextInfo = {
			// encKey
			messageSecret: message.poll.messageSecret || randomBytes(32)
		}

		const pollCreationMessage = {
			name: message.poll.name,
			selectableOptionsCount: message.poll.selectableCount,
			options: message.poll.values.map(value => ({ optionName: typeof value === 'string' ? value : value.name }))
		}

		if (message.poll.toAnnouncementGroup) {
			// poll v2 is for community announcement groups (single select and multiple)
			m.pollCreationMessageV2 = pollCreationMessage
		} else {
			if (message.poll.selectableCount === 1) {
				//poll v3 is for single select polls
				m.pollCreationMessageV3 = pollCreationMessage
			} else {
				// poll for multiple choice polls
				m.pollCreationMessage = pollCreationMessage
			}
		}
	} else if (hasNonNullishProperty(message, 'album')) {
		const album = (message as any).album
		if (Array.isArray(album)) {
			const expectedVideoCount = album.filter((item: any) => item?.video).length
			const expectedImageCount = album.filter((item: any) => item?.image).length
			if (expectedVideoCount + expectedImageCount < 2) {
				throw new Boom('Minimum provide 2 media to upload album message', { statusCode: 400 })
			}

			m.albumMessage = {
				expectedImageCount,
				expectedVideoCount,
				...((message as any).caption ? { caption: String((message as any).caption) } : {})
			}
		} else {
			m.albumMessage = {
				expectedImageCount: album.expectedImageCount,
				expectedVideoCount: album.expectedVideoCount
			}
		}
	} else if (hasNonNullishProperty(message, 'albumMessage')) {
		throw new Boom('albumMessage must be sent through sendMessage', { statusCode: 400 })
	} else if (hasNonNullishProperty(message, 'stickerPack')) {
		const { zip } = await import('fflate')
		const { name, publisher, description, packId, stickers, cover } = message.stickerPack
		if (!stickers.length) throw new Boom('Sticker pack must contain at least one sticker', { statusCode: 400 })
		if (stickers.length > 60) throw new Boom('Sticker pack exceeds the maximum limit of 60 stickers', { statusCode: 400 })

		type SharpPipeline = {
			webp: () => SharpPipeline
			resize: (width: number, height: number) => SharpPipeline
			jpeg: () => SharpPipeline
			toBuffer: () => Promise<Buffer>
		}
		const sharpPackage = 'sharp'
		const sharpModule = await import(sharpPackage).catch(() => undefined)
		const sharp = (sharpModule?.default ?? sharpModule) as (((input: Buffer) => SharpPipeline) | undefined)
		const stickerPackId = packId || generateMessageIDV2()
		const isWebP = (buffer: Buffer) =>
			buffer.length >= 12 &&
			buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
			buffer.subarray(8, 12).toString('ascii') === 'WEBP'
		const isAnimatedWebP = (buffer: Buffer) => {
			if (!isWebP(buffer)) return false
			let offset = 12
			while (offset < buffer.length - 8) {
				const tag = buffer.toString('ascii', offset, offset + 4)
				const size = buffer.readUInt32LE(offset + 4)
				if ((tag === 'VP8X' && (buffer[offset + 8]! & 0x02) !== 0) || tag === 'ANIM' || tag === 'ANMF') return true
				offset += 8 + size + (size % 2)
			}
			return false
		}
		const readMedia = async (media: WAMediaUpload): Promise<Buffer> => {
			if (Buffer.isBuffer(media)) return media
			if ('stream' in media) {
				const chunks: Buffer[] = []
				for await (const chunk of media.stream) chunks.push(Buffer.from(chunk))
				return Buffer.concat(chunks)
			}
			const url = media.url.toString()
			if (url.startsWith('data:')) {
				const encodedData = url.split(',')[1]
				if (!encodedData) throw new Boom('Invalid sticker data URL', { statusCode: 400 })
				return Buffer.from(encodedData, 'base64')
			}
			const response = await fetch(url, options.options)
			if (!response.ok) throw new Boom(`Failed to fetch sticker media (${response.status})`, { statusCode: response.status })
			return Buffer.from(await response.arrayBuffer())
		}
		const toWebP = async (buffer: Buffer) => {
			if (isWebP(buffer)) return buffer
			if (!sharp) throw new Boom('sharp is required to convert non-WebP sticker media', { statusCode: 500 })
			return sharp(buffer).webp().toBuffer()
		}

		const isStickerDescriptor = (
			item: StickerPackContent['stickers'][number]
		): item is Exclude<StickerPackContent['stickers'][number], WAMediaUpload> =>
			typeof item === 'object' && item !== null && !Buffer.isBuffer(item) && 'sticker' in item
		const zipData: Record<string, [Uint8Array, { level: 0 }]> = {}
		const stickerMetadata = await Promise.all(
			stickers.map(async (item, index) => {
				const media = isStickerDescriptor(item) ? item.sticker : item
				const webp = await toWebP(await readMedia(media))
				if (webp.length > 1024 * 1024) {
					throw new Boom(`Sticker ${index} exceeds 1 MB`, { statusCode: 413 })
				}
				const hash = sha256(webp).toString('base64').replace(/\//g, '-')
				const fileName = `${hash}.webp`
				zipData[fileName] = [new Uint8Array(webp), { level: 0 }]
				return {
					fileName,
					mimetype: 'image/webp',
					isAnimated: isAnimatedWebP(webp),
					emojis: isStickerDescriptor(item) ? item.emojis ?? [] : [],
					accessibilityLabel: isStickerDescriptor(item) ? item.accessibilityLabel ?? '' : ''
				}
			})
		)
		const firstSticker = stickers[0]!
		const coverMedia = cover ?? (isStickerDescriptor(firstSticker) ? firstSticker.sticker : firstSticker)
		const coverWebP = await toWebP(await readMedia(coverMedia))
		const trayIconFileName = `${stickerPackId}.webp`
		zipData[trayIconFileName] = [new Uint8Array(coverWebP), { level: 0 }]
		const zipBuffer = await new Promise<Buffer>((resolve, reject) => {
			zip(zipData, (error, data) => {
				if (error) reject(error)
				else resolve(Buffer.from(data))
			})
		})
		const uploadPack = await encryptedStream(zipBuffer, 'sticker-pack', { logger: options.logger, opts: options.options })
		const stickerPackUpload = await options.upload(uploadPack.encFilePath, {
				fileEncSha256B64: uploadPack.fileEncSha256.toString('base64'),
				mediaType: 'sticker-pack',
				timeoutMs: options.mediaUploadTimeoutMs
			}).finally(() => fs.unlink(uploadPack.encFilePath).catch(() => undefined))
		const stickerPackMessage: proto.Message.IStickerPackMessage = {
			name,
			publisher,
			stickerPackId,
			packDescription: description,
			stickerPackOrigin: WAProto.Message.StickerPackMessage.StickerPackOrigin.THIRD_PARTY,
			stickerPackSize: zipBuffer.length,
			stickers: stickerMetadata,
			fileSha256: uploadPack.fileSha256,
			fileEncSha256: uploadPack.fileEncSha256,
			mediaKey: uploadPack.mediaKey,
			directPath: stickerPackUpload.directPath,
			fileLength: uploadPack.fileLength,
			mediaKeyTimestamp: unixTimestampSeconds(),
			trayIconFileName,
			contextInfo: { ...message.contextInfo, ...(message.mentions ? { mentionedJid: message.mentions } : {}) }
		}
		m.stickerPackMessage = stickerPackMessage
		if (sharp) {
			try {
				const thumbnail = await sharp(coverWebP).resize(252, 252).jpeg().toBuffer()
				const encryptedThumbnail = await encryptedStream(thumbnail, 'thumbnail-sticker-pack', {
					logger: options.logger,
					opts: options.options,
					mediaKey: uploadPack.mediaKey
				})
				const thumbnailUpload = await options.upload(encryptedThumbnail.encFilePath, {
						fileEncSha256B64: encryptedThumbnail.fileEncSha256.toString('base64'),
						mediaType: 'thumbnail-sticker-pack',
						timeoutMs: options.mediaUploadTimeoutMs
					}).finally(() => fs.unlink(encryptedThumbnail.encFilePath).catch(() => undefined))
				Object.assign(stickerPackMessage, {
					thumbnailDirectPath: thumbnailUpload.directPath,
					thumbnailSha256: encryptedThumbnail.fileSha256,
					thumbnailEncSha256: encryptedThumbnail.fileEncSha256,
					thumbnailHeight: 252,
					thumbnailWidth: 252,
					imageDataHash: sha256(thumbnail).toString('base64')
				})
			} catch (error) {
				options.logger?.warn({ err: error }, 'failed to generate sticker-pack thumbnail')
			}
		}
	} else if (hasNonNullishProperty(message, 'sharePhoneNumber')) {
		m.protocolMessage = {
			type: proto.Message.ProtocolMessage.Type.SHARE_PHONE_NUMBER
		}
	} else if (hasNonNullishProperty(message, 'requestPhoneNumber')) {
		m.requestPhoneNumberMessage = {}
	} else if (hasNonNullishProperty(message, 'limitSharing')) {
		m.protocolMessage = {
			type: proto.Message.ProtocolMessage.Type.LIMIT_SHARING,
			limitSharing: {
				sharingLimited: message.limitSharing === true,
				trigger: 1,
				limitSharingSettingTimestamp: Date.now(),
				initiatedByMe: true
			}
		}
	} else if (
		'requestPaymentMessage' in message ||
		'productMessage' in message ||
		'interactiveMessage' in message ||
		'interactiveButtons' in message ||
		'eventMessage' in message ||
		'pollResultMessage' in message ||
		'groupStatusMessage' in message ||
		'audioSticker' in message
	) {
		throw new Boom('Dugong message types must be sent through sendMessage', { statusCode: 400 })
	} else {
		m = await prepareWAMessageMedia(message, options)
	}

	m = (await applyPostContent(m, message, options, extraHelpers)) as WAMessageContent

	if (hasOptionalProperty(message, 'messageAssociation' as any) && !!(message as any).messageAssociation) {
		m.messageContextInfo = m.messageContextInfo || {}
		m.messageContextInfo.messageAssociation = (message as any).messageAssociation
	}

	if (shouldIncludeReportingToken(m)) {
		m.messageContextInfo = m.messageContextInfo || {}
		if (!m.messageContextInfo.messageSecret) {
			m.messageContextInfo.messageSecret = randomBytes(32)
		}
	}

	return WAProto.Message.create(m)
}

export const generateWAMessageFromContent = (
	jid: string,
	message: WAMessageContent,
	options: MessageGenerationOptionsFromContent
) => {
	// set timestamp to now
	// if not specified
	if (!options.timestamp) {
		options.timestamp = new Date()
	}

	const innerMessage = normalizeMessageContent(message)!
	const key = getContentType(innerMessage)! as Exclude<keyof proto.IMessage, 'conversation'>
	const timestamp = unixTimestampSeconds(options.timestamp)
	const { quoted, userJid } = options

	const quotedContentType = quoted ? getContentType(normalizeMessageContent(quoted.message)) : undefined
	if (quoted && (!quotedContentType || !key || !innerMessage[key])) {
		// an undecrypted/empty quoted message used to throw here and silence every send in that chat
		(options as { logger?: ILogger }).logger?.warn?.(
			{ jid, quotedId: quoted.key?.id, quotedContentType, contentType: key },
			'nothing quotable here, sending without the quote'
		)
	} else if (quoted && !isJidNewsletter(jid)) {
		const participant = quoted.key.fromMe
			? userJid // TODO: Add support for LIDs
			: quoted.participant || quoted.key.participant || quoted.key.remoteJid

		const normalizedQuoted = normalizeMessageContent(quoted.message)!
		const msgType = quotedContentType!
		// strip any redundant properties
		const quotedMsg = proto.Message.create({ [msgType]: normalizedQuoted[msgType] })

		const quotedContent = quotedMsg[msgType]
		if (typeof quotedContent === 'object' && quotedContent && 'contextInfo' in quotedContent) {
			delete quotedContent.contextInfo
		}

		const contextInfo: proto.IContextInfo =
			('contextInfo' in innerMessage[key]! && innerMessage[key]?.contextInfo) || {}
		contextInfo.participant = jidNormalizedUser(participant!)
		contextInfo.stanzaId = quoted.key.id
		contextInfo.quotedMessage = quotedMsg

		// if a participant is quoted, then it must be a group
		// hence, remoteJid of group must also be entered
		if (jid !== quoted.key.remoteJid) {
			contextInfo.remoteJid = quoted.key.remoteJid
		}

		if (contextInfo && innerMessage[key]) {
			/* @ts-ignore */
			innerMessage[key].contextInfo = contextInfo
		}
	}

	if (
		// if we want to send a disappearing message
		!!options?.ephemeralExpiration &&
		// and it's not a protocol message -- delete, toggle disappear message
		key !== 'protocolMessage' &&
		// already not converted to disappearing message
		key !== 'ephemeralMessage' &&
		// newsletters don't support ephemeral messages
		!isJidNewsletter(jid)
	) {
		/* @ts-ignore */
		innerMessage[key].contextInfo = {
			...((innerMessage[key] as any).contextInfo || {}),
			expiration: options.ephemeralExpiration || WA_DEFAULT_EPHEMERAL
			//ephemeralSettingTimestamp: options.ephemeralOptions.eph_setting_ts?.toString()
		}
	}

	message = WAProto.Message.create(message)

	const messageJSON = {
		key: {
			remoteJid: jid,
			fromMe: true,
			id: options?.messageId || generateMessageIDV2()
		},
		message: message,
		messageTimestamp: timestamp,
		messageStubParameters: [],
		participant: isJidGroup(jid) || isJidStatusBroadcast(jid) ? userJid : undefined, // TODO: Add support for LIDs
		status: WAMessageStatus.PENDING
	}
	return WAProto.WebMessageInfo.fromObject(messageJSON) as WAMessage
}

export const generateWAMessage = async (jid: string, content: AnyMessageContent, options: MessageGenerationOptions) => {
	// ensure msg ID is with every log
	options.logger = options?.logger?.child({ msgId: options.messageId })
	// Pass jid in the options to generateWAMessageContent
	return generateWAMessageFromContent(jid, await generateWAMessageContent(content, { ...options, jid }), options)
}

/** Get the key to access the true type of content */
export const getContentType = (content: proto.IMessage | undefined) => {
	if (content) {
		const keys = Object.keys(content)
		const key = keys.find(k => (k === 'conversation' || k.includes('Message')) && k !== 'senderKeyDistributionMessage')
		return key as keyof typeof content
	}
}

/**
 * Normalizes ephemeral, view once messages to regular message content
 * Eg. image messages in ephemeral messages, in view once messages etc.
 * @param content
 * @returns
 */
/** Wrapper messages that carry another message in `.message`; unwrapped by normalizeMessageContent. */
export const FUTURE_PROOF_MESSAGE_KEYS = [
	'acp2SettingMessage',
	'associatedChildMessage',
	'audioStickerMessage',
	'botForwardedMessage',
	'botGroupParticipantMessage',
	'botInvokeMessage',
	'botPlatformRegistrationSuccessMessage',
	'botTaskMessage',
	'documentWithCaptionMessage',
	'editedMessage',
	'ephemeralMessage',
	'eventCoverImage',
	'groupMentionedMessage',
	'groupStatusMentionMessage',
	'groupStatusMessage',
	'groupStatusMessageV2',
	'limitSharingMessage',
	'lottieStickerMessage',
	'newsletterAdminProfileMessage',
	'newsletterAdminProfileMessageV2',
	'newsletterAdminProfileStatusMessage',
	'newsletterScheduledMessage',
	'pollCreationMessageV4',
	'pollCreationOptionImageMessage',
	'questionMessage',
	'questionReplyMessage',
	'spoilerMessage',
	'statusAddYours',
	'statusMentionMessage',
	'viewOnceMessage',
	'viewOnceMessageV2',
	'viewOnceMessageV2Extension'
] as const

const getFutureProofMessage = (message: WAMessageContent | null | undefined): { message?: WAMessageContent | null } | undefined => {
	if (!message) {
		return undefined
	}

	for (const key of FUTURE_PROOF_MESSAGE_KEYS) {
		const wrapper = (message as Record<string, any>)[key]
		if (wrapper) {
			return wrapper
		}
	}

	return undefined
}

export const normalizeMessageContent = (content: WAMessageContent | null | undefined): WAMessageContent | undefined => {
	if (!content) {
		return undefined
	}

	// set max iterations to prevent an infinite loop
	for (let i = 0; i < 5; i++) {
		const inner = getFutureProofMessage(content)
		if (!inner) {
			break
		}

		content = inner.message
	}

	return content!
}

/**
 * Extract the true message content from a message
 * Eg. extracts the inner message from a disappearing message/view once message
 */
export const extractMessageContent = (content: WAMessageContent | undefined | null): WAMessageContent | undefined => {
	const extractFromTemplateMessage = (
		msg: proto.Message.TemplateMessage.IHydratedFourRowTemplate | proto.Message.IButtonsMessage
	) => {
		if (msg.imageMessage) {
			return { imageMessage: msg.imageMessage }
		} else if (msg.documentMessage) {
			return { documentMessage: msg.documentMessage }
		} else if (msg.videoMessage) {
			return { videoMessage: msg.videoMessage }
		} else if (msg.locationMessage) {
			return { locationMessage: msg.locationMessage }
		} else {
			return {
				conversation:
					'contentText' in msg ? msg.contentText : 'hydratedContentText' in msg ? msg.hydratedContentText : ''
			}
		}
	}

	content = normalizeMessageContent(content)

	if (content?.buttonsMessage) {
		return extractFromTemplateMessage(content.buttonsMessage)
	}

	if (content?.templateMessage?.hydratedFourRowTemplate) {
		return extractFromTemplateMessage(content?.templateMessage?.hydratedFourRowTemplate)
	}

	if (content?.templateMessage?.hydratedTemplate) {
		return extractFromTemplateMessage(content?.templateMessage?.hydratedTemplate)
	}

	if (content?.templateMessage?.fourRowTemplate) {
		return extractFromTemplateMessage(content?.templateMessage?.fourRowTemplate)
	}

	return content
}

/**
 * Returns the device predicted by message ID
 */
export const getDevice = (id: string) =>
	/^3A.{18}$/.test(id)
		? 'ios'
		: /^3E.{20}$/.test(id)
			? 'web'
			: /^(.{21}|.{32})$/.test(id)
				? 'android'
				: /^(3F|.{18}$)/.test(id)
					? 'desktop'
					: 'unknown'

/** Upserts a receipt in the message */
export const updateMessageWithReceipt = (msg: Pick<WAMessage, 'userReceipt'>, receipt: MessageUserReceipt) => {
	msg.userReceipt = msg.userReceipt || []
	const recp = msg.userReceipt.find(m => m.userJid === receipt.userJid)
	if (recp) {
		Object.assign(recp, receipt)
	} else {
		msg.userReceipt.push(receipt)
	}
}

/** Update the message with a new reaction */
export const updateMessageWithReaction = (msg: Pick<WAMessage, 'reactions'>, reaction: proto.IReaction) => {
	const authorID = getKeyAuthor(reaction.key)

	const reactions = (msg.reactions || []).filter(r => getKeyAuthor(r.key) !== authorID)
	reaction.text = reaction.text || ''
	reactions.push(reaction)
	msg.reactions = reactions
}

/** Update the message with a new poll update */
export const updateMessageWithPollUpdate = (msg: Pick<WAMessage, 'pollUpdates'>, update: proto.IPollUpdate) => {
	const authorID = getKeyAuthor(update.pollUpdateMessageKey)

	const reactions = (msg.pollUpdates || []).filter(r => getKeyAuthor(r.pollUpdateMessageKey) !== authorID)
	if (update.vote?.selectedOptions?.length) {
		reactions.push(update)
	}

	msg.pollUpdates = reactions
}

/** Update the message with a new event response */
export const updateMessageWithEventResponse = (
	msg: Pick<WAMessage, 'eventResponses'>,
	update: proto.IEventResponse
) => {
	const authorID = getKeyAuthor(update.eventResponseMessageKey)

	const responses = (msg.eventResponses || []).filter(r => getKeyAuthor(r.eventResponseMessageKey) !== authorID)
	responses.push(update)

	msg.eventResponses = responses
}

type VoteAggregation = {
	name: string
	voters: string[]
}

/**
 * Aggregates all poll updates in a poll.
 * @param msg the poll creation message
 * @param meId your jid
 * @returns A list of options & their voters
 */
export function getAggregateVotesInPollMessage(
	{ message, pollUpdates }: Pick<WAMessage, 'pollUpdates' | 'message'>,
	meId?: string
) {
	const opts =
		message?.pollCreationMessage?.options ||
		message?.pollCreationMessageV2?.options ||
		message?.pollCreationMessageV3?.options ||
		[]
	const voteHashMap = opts.reduce(
		(acc, opt) => {
			const hash = sha256(Buffer.from(opt.optionName || '')).toString()
			acc[hash] = {
				name: opt.optionName || '',
				voters: []
			}
			// photo poll options carry their own hash; a vote may name the option by it
			if (opt.optionHash) {
				acc[Buffer.from(opt.optionHash, 'hex').toString()] = acc[hash]!
			}

			return acc
		},
		{} as { [_: string]: VoteAggregation }
	)

	for (const update of pollUpdates || []) {
		const { vote } = update
		if (!vote) {
			continue
		}

		for (const option of vote.selectedOptions || []) {
			const hash = option.toString()
			let data = voteHashMap[hash]
			if (!data) {
				voteHashMap[hash] = {
					name: 'Unknown',
					voters: []
				}
				data = voteHashMap[hash]
			}

			voteHashMap[hash]!.voters.push(getKeyAuthor(update.pollUpdateMessageKey, meId))
		}
	}

	// a photo poll option is reachable by two keys: list it once
	return [...new Set(Object.values(voteHashMap))]
}

type ResponseAggregation = {
	response: string
	responders: string[]
}

/**
 * Aggregates all event responses in an event message.
 * @param msg the event creation message
 * @param meId your jid
 * @returns A list of response types & their responders
 */
export function getAggregateResponsesInEventMessage(
	{ eventResponses }: Pick<WAMessage, 'eventResponses'>,
	meId?: string
) {
	const responseTypes = ['GOING', 'NOT_GOING', 'MAYBE']
	const responseMap: { [_: string]: ResponseAggregation } = {}

	for (const type of responseTypes) {
		responseMap[type] = {
			response: type,
			responders: []
		}
	}

	for (const update of eventResponses || []) {
		const responseType = (update as any).eventResponse || 'UNKNOWN'
		if (responseType !== 'UNKNOWN' && responseMap[responseType]) {
			responseMap[responseType].responders.push(getKeyAuthor(update.eventResponseMessageKey, meId))
		}
	}

	return Object.values(responseMap)
}

/** Given a list of message keys, aggregates them by chat & sender. Useful for sending read receipts in bulk */
export const aggregateMessageKeysNotFromMe = (keys: WAMessageKey[]) => {
	const keyMap: { [id: string]: { jid: string; participant: string | undefined; messageIds: string[] } } = {}
	for (const { remoteJid, id, participant, fromMe } of keys) {
		if (!fromMe) {
			const uqKey = `${remoteJid}:${participant || ''}`
			if (!keyMap[uqKey]) {
				keyMap[uqKey] = {
					jid: remoteJid!,
					participant: participant!,
					messageIds: []
				}
			}

			keyMap[uqKey].messageIds.push(id!)
		}
	}

	return Object.values(keyMap)
}

type DownloadMediaMessageContext = {
	reuploadRequest: (msg: WAMessage) => Promise<WAMessage>
	logger: ILogger
}

const REUPLOAD_REQUIRED_STATUS = [410, 404]

/**
 * Downloads the given message. Throws an error if it's not a media message
 */
export const downloadMediaMessage = async <Type extends 'buffer' | 'stream'>(
	message: WAMessage,
	type: Type,
	options: MediaDownloadOptions,
	ctx?: DownloadMediaMessageContext
) => {
	const result = await downloadMsg().catch(async error => {
		if (
			ctx &&
			typeof error?.status === 'number' && // treat errors with status as HTTP failures requiring reupload
			REUPLOAD_REQUIRED_STATUS.includes(error.status as number)
		) {
			ctx.logger.info({ key: message.key }, 'sending reupload media request...')
			// request reupload
			message = await ctx.reuploadRequest(message)
			const result = await downloadMsg()
			return result
		}

		throw error
	})

	return result as Type extends 'buffer' ? Buffer : Transform

	async function downloadMsg() {
		const mContent = extractMessageContent(message.message)
		if (!mContent) {
			throw new Boom('No message present', { statusCode: 400, data: message })
		}

		const contentType = getContentType(mContent)
		let mediaType = contentType?.replace('Message', '') as MediaType
		const media = mContent[contentType!]

		if (!media || typeof media !== 'object' || (!('url' in media) && !('thumbnailDirectPath' in media))) {
			throw new Boom(`"${contentType}" message is not a media message`)
		}

		let download: DownloadableMessage
		if ('thumbnailDirectPath' in media && !('url' in media)) {
			download = {
				directPath: media.thumbnailDirectPath,
				mediaKey: media.mediaKey
			}
			mediaType = 'thumbnail-link'
		} else {
			download = media
		}

		const stream = await downloadContentFromMessage(download, mediaType, options)
		if (type === 'buffer') {
			const bufferArray: Buffer[] = []
			for await (const chunk of stream) {
				bufferArray.push(chunk)
			}

			return Buffer.concat(bufferArray)
		}

		return stream
	}
}

/** Checks whether the given message is a media message; if it is returns the inner content */
export const assertMediaContent = (content: proto.IMessage | null | undefined) => {
	content = extractMessageContent(content)
	const mediaContent =
		content?.documentMessage ||
		content?.imageMessage ||
		content?.videoMessage ||
		content?.audioMessage ||
		content?.stickerMessage
	if (!mediaContent) {
		throw new Boom('given message is not a media message', { statusCode: 400, data: content })
	}

	return mediaContent
}

/** True when the content needs a `<biz>` node on the stanza (buttons, lists, templates, native flow, carousels). */
export const shouldIncludeBizBinaryNode = (message: proto.IMessage) =>
	!!(
		message.buttonsMessage ||
		message.listMessage ||
		message.templateMessage ||
		(message.interactiveMessage &&
			(message.interactiveMessage.nativeFlowMessage ||
				message.interactiveMessage.carouselMessage?.cards?.some(card => card?.nativeFlowMessage)))
	)

export {
	getPollOptionHash,
	hasValidAlbumMedia,
	hasValidCarouselHeader,
	hasValidInteractiveHeader,
	nativeFlowButtonsViolateConstraints,
	prepareLinkThumbnail
} from './messages-extra.js'
