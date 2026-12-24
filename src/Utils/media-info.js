// Lyndrā-Blanys: read url / mediaKey / hashes from any message, including view-once and replies.
import { extractMessageContent, getContentType } from './messages.js';

const MEDIA_TYPES = ['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage', 'stickerMessage', 'ptvMessage', 'lottieStickerMessage', 'stickerPackMessage'];
const WRAPPERS = ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'ephemeralMessage', 'documentWithCaptionMessage', 'editedMessage', 'botInvokeMessage', 'lottieStickerMessage', 'groupStatusMessageV2', 'groupStatusMessage', 'audioStickerMessage'];

const toBuf = (value) => {
    if (!value) return undefined;
    if (Buffer.isBuffer(value)) return value;
    if (value instanceof Uint8Array) return Buffer.from(value);
    if (typeof value === 'string') return Buffer.from(value, 'base64');
    if (value?.type === 'Buffer' && Array.isArray(value.data)) return Buffer.from(value.data);
    return undefined;
};

const describeSound = audio => {
    const key = toBuf(audio.mediaKey);
    const url = audio.url || undefined;
    const directPath = audio.directPath || undefined;
    return {
        url,
        directPath,
        mediaKey: key,
        mediaKeyBase64: key?.toString('base64'),
        fileSha256: toBuf(audio.fileSha256),
        fileEncSha256: toBuf(audio.fileEncSha256),
        fileLength: audio.fileLength != null ? Number(audio.fileLength) : undefined,
        mimetype: audio.mimetype || undefined,
        seconds: audio.seconds,
        hasKey: !!key?.length && !!(url || directPath)
    };
};

/** names of the wrappers a message is nested in, outermost first */
const wrapperChain = (content) => {
    const chain = [];
    let current = content;
    for (let depth = 0; depth < 8 && current && typeof current === 'object'; depth++) {
        const name = WRAPPERS.find(key => current[key]);
        if (!name) break;
        chain.push(name);
        current = current[name]?.message;
    }
    return chain;
};

/**
 * Describe the media inside a message. Works on a full WAMessage (`{ key, message }`) or a bare
 * `message` object, opens view-once / ephemeral / edited wrappers, and can read the quoted message.
 *
 * Returns `null` when there is no media. Note: WhatsApp often strips `mediaKey` and `url` from the
 * quoted copy of a view-once message, so `hasKey` tells you whether anything can be downloaded.
 *
 * @param {object} message a WAMessage or its `.message`
 * @param {{ quoted?: boolean }} [options] quoted: read the message this one replies to
 */
export const getMediaInfo = (message, options = {}) => {
    let content = message?.message && !message?.conversation ? message.message : message;
    if (options.quoted) {
        const inner = extractMessageContent(content);
        const type = inner ? getContentType(inner) : undefined;
        const quotedMessage = type ? inner[type]?.contextInfo?.quotedMessage : undefined;
        if (!quotedMessage) return null;
        content = quotedMessage;
    }
    if (!content) return null;
    const wrappers = wrapperChain(content);
    const inner = extractMessageContent(content);
    if (!inner) return null;
    const type = MEDIA_TYPES.find(key => inner[key]);
    if (!type) return null;
    const media = inner[type];
    const mediaKey = toBuf(media.mediaKey);
    const url = media.url || undefined;
    const directPath = media.directPath || undefined;
    return {
        type,
        mediaType: type.replace('Message', ''),
        wrappers,
        viewOnce: media.viewOnce === true || wrappers.some(name => name.startsWith('viewOnce')),
        url,
        directPath,
        mediaKey,
        mediaKeyBase64: mediaKey?.toString('base64'),
        fileSha256: toBuf(media.fileSha256),
        fileEncSha256: toBuf(media.fileEncSha256),
        fileLength: media.fileLength != null ? Number(media.fileLength) : undefined,
        mimetype: media.mimetype || undefined,
        seconds: media.seconds,
        ptt: media.ptt,
        gifPlayback: media.gifPlayback,
        caption: media.caption || undefined,
        fileName: media.fileName || undefined,
        hasKey: !!mediaKey?.length && !!(url || directPath),
        audioSticker: type === 'stickerMessage' && media.audioMessage ? describeSound(media.audioMessage) : null,
        content: inner,
        media
    };
};
