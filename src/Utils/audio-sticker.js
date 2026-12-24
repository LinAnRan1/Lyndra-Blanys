// Lyndrā-Blanys: stickers that carry a sound (audioStickerMessage > stickerMessage > audioMessage).
import { MAX_AUDIO_INPUT_BYTES, MAX_TRANSCODE_INPUT_BYTES, MAX_TRANSCODE_OUTPUT_BYTES } from './media-limits.js';
import { Boom } from '@hapi/boom';
import { PassThrough } from 'stream';
import { extractMessageContent, prepareWAMessageMedia } from './messages.js';
import { downloadContentFromMessage, getImageProcessingLibrary, getStream, toBuffer } from './messages-media.js';
import { loadFfmpeg } from './optional-media.js';

const toContent = message => (message?.message && !message?.conversation ? message.message : message);

/**
 * Read the two halves of an audio sticker. Works on a full WAMessage or a bare `message`, and opens
 * the audioStickerMessage wrapper (and any ephemeral / view-once wrapper around it).
 * Returns `null` when the message is not a sticker with a sound.
 * @param {object} message
 */
export const getAudioSticker = message => {
    const inner = extractMessageContent(toContent(message));
    const sticker = inner?.stickerMessage;
    const audio = sticker?.audioMessage;
    if (!sticker || !audio) {
        return null;
    }
    return {
        sticker,
        audio,
        seconds: audio.seconds != null ? Number(audio.seconds) : undefined,
        mimetype: audio.mimetype || undefined,
        animated: !!sticker.isAnimated
    };
};

export const isAudioSticker = message => getAudioSticker(message) !== null;

const readAll = async stream => {
    const chunks = [];
    for await (const chunk of stream) {
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
};

/**
 * Download both the sticker image and its sound.
 * @param {object} message
 * @param {object} [options] same options as downloadContentFromMessage
 * @returns {Promise<{ sticker: Buffer, audio: Buffer }>}
 */
export const downloadAudioSticker = async (message, options = {}) => {
    const parts = getAudioSticker(message);
    if (!parts) {
        throw new Boom('this message is not an audio sticker', { statusCode: 400 });
    }
    const [sticker, audio] = await Promise.all([
        downloadContentFromMessage(parts.sticker, 'sticker', options).then(readAll),
        downloadContentFromMessage(parts.audio, 'audio', options).then(readAll)
    ]);
    return { sticker, audio };
};

const AUDIO_MIMETYPES = new Set(['audio/ogg; codecs=opus', 'audio/mp4', 'audio/m4a', 'audio/x-m4a']);
const STICKER_MIMETYPES = new Set(['image/webp', 'application/was']);
const mediaInput = value => (typeof value === 'string' || value instanceof URL ? { url: value } : value);
const isMp4 = buffer => buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp';
const isWebp = buffer => buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';

const isAnimatedWebp = buffer => {
    let offset = 12;
    while (offset + 8 <= buffer.length) {
        const chunk = buffer.toString('ascii', offset, offset + 4);
        const size = buffer.readUInt32LE(offset + 4);
        if (chunk === 'ANIM' || chunk === 'ANMF') {
            return true;
        }
        if (chunk === 'VP8X' && offset + 8 < buffer.length && (buffer[offset + 8] & 0x02)) {
            return true;
        }
        offset += 8 + size + (size % 2);
    }
    return false;
};

const runFfmpeg = async (media, options, outputOptions, errorMessage, maxOutputBytes = MAX_TRANSCODE_OUTPUT_BYTES) => {
    const ffmpeg = await loadFfmpeg();
    const { stream } = await getStream(mediaInput(media), options.options);
    const output = new PassThrough();
    const chunks = [];
    let total = 0;
    let command;
    let failed = false;
    const cleanup = () => {
        output.destroy();
        stream.destroy?.();
    };
    try {
        await new Promise((resolve, reject) => {
            // one failure path: stop ffmpeg, free both streams, reject once
            const fail = error => {
                if (failed) {
                    return;
                }
                failed = true;
                command?.kill?.('SIGKILL');
                cleanup();
                reject(error);
            };
            output.on('data', chunk => {
                total += chunk.length;
                if (maxOutputBytes > 0 && total > maxOutputBytes) {
                    fail(new Boom(`${errorMessage} (output exceeds ${maxOutputBytes} bytes)`, { statusCode: 413 }));
                    return;
                }
                chunks.push(chunk);
            });
            output.on('end', resolve);
            output.on('error', fail);
            command = ffmpeg(stream).outputOptions(outputOptions).on('error', fail);
            command.pipe(output, { end: true });
        });
        const buffer = Buffer.concat(chunks);
        if (!buffer.length) {
            throw new Boom(errorMessage, { statusCode: 400 });
        }
        return buffer;
    }
    finally {
        cleanup();
    }
};

const videoToWebp = (video, options) => runFfmpeg(video, options, [
    '-vf', 'format=rgba,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000',
    '-c:v', 'libwebp_anim', '-lossless', '0', '-q:v', '75', '-loop', '0', '-an', '-f', 'webp'
], 'ffmpeg produced an empty animated sticker');

const imageToWebp = async (image, options) => {
    const { stream } = await getStream(mediaInput(image), options.options);
    const source = await toBuffer(stream, { maxBytes: MAX_TRANSCODE_INPUT_BYTES });
    if (isWebp(source)) {
        return { buffer: source, isAnimated: isAnimatedWebp(source) };
    }
    if (isMp4(source)) {
        return { buffer: await videoToWebp(source, options), isAnimated: true, isVideo: true };
    }
    const lib = await getImageProcessingLibrary();
    let buffer;
    if (lib.sharp?.default) {
        buffer = await lib.sharp.default(source, { animated: true }).resize(512, 512, { fit: 'inside' }).webp({ quality: 80 }).toBuffer();
    }
    else if (lib.image?.Transformer) {
        buffer = await new lib.image.Transformer(source).resize(512, 512).webp(80);
    }
    else {
        throw new Boom('image conversion needs sharp or @napi-rs/image', { statusCode: 400 });
    }
    buffer = Buffer.from(buffer);
    return { buffer, isAnimated: isAnimatedWebp(buffer) };
};

const prepareSound = async (audio, audioOptions, options) => {
    const { stream } = await getStream(mediaInput(audio), options.options);
    const source = await toBuffer(stream, { maxBytes: MAX_AUDIO_INPUT_BYTES });
    if (!source.length) {
        throw new Boom('audio sticker audio is empty', { statusCode: 400 });
    }
    if (source.toString('ascii', 0, 4) === 'OggS' && source.includes(Buffer.from('OpusHead'))) {
        audioOptions.mimetype = 'audio/ogg; codecs=opus';
        return { media: source, audioOptions };
    }
    if (isMp4(source)) {
        if (!AUDIO_MIMETYPES.has(audioOptions.mimetype?.toLowerCase()) || audioOptions.mimetype === 'audio/ogg; codecs=opus') {
            audioOptions.mimetype = 'audio/mp4';
        }
        return { media: source, audioOptions };
    }
    const media = await runFfmpeg(source, options, ['-vn', '-c:a', 'libopus', '-b:a', '64k', '-f', 'ogg'], 'ffmpeg produced empty ogg/opus audio');
    audioOptions.mimetype = 'audio/ogg; codecs=opus';
    return { media, audioOptions };
};

/**
 * Build the `audioStickerMessage` for `{ sticker | image | video, audio | audioUrl }`.
 * The picture becomes a webp sticker and the sound ogg/opus (ffmpeg is used when they are not yet).
 * `seconds` / `mimetype` at the top level, or `stickerOptions` / `audioOptions`, are passed to the two media messages.
 */
export const prepareAudioStickerMessage = async (content, options = {}) => {
    const kinds = ['sticker', 'image', 'video'].filter(kind => content?.[kind] != null);
    if (kinds.length !== 1) {
        throw new Boom('audio sticker needs exactly one of { sticker, image, video }', { statusCode: 400 });
    }
    const audio = content.audio ?? content.audioUrl;
    if (audio == null) {
        throw new Boom('audio sticker needs { audio } or { audioUrl }', { statusCode: 400 });
    }
    const stickerOptions = { ...content.stickerOptions };
    const audioOptions = { ...content.audioOptions };
    if (content.seconds != null) {
        audioOptions.seconds = content.seconds;
    }
    if (content.mimetype && !audioOptions.mimetype) {
        audioOptions.mimetype = content.mimetype;
    }
    stickerOptions.mimetype ||= 'image/webp';
    if (!STICKER_MIMETYPES.has(stickerOptions.mimetype.toLowerCase())) {
        throw new Boom('audio sticker media must be image/webp or application/was', { statusCode: 400 });
    }
    const kind = kinds[0];
    let visual;
    let isAnimated = true;
    if (kind === 'video') {
        visual = await videoToWebp(content.video, options);
        stickerOptions.mimetype = 'image/webp';
        stickerOptions.width = 512;
        stickerOptions.height = 512;
    }
    else if (kind === 'image') {
        const converted = await imageToWebp(content.image, options);
        visual = converted.buffer;
        isAnimated = converted.isAnimated;
        stickerOptions.mimetype = 'image/webp';
        if (converted.isVideo) {
            stickerOptions.width = 512;
            stickerOptions.height = 512;
        }
    }
    else {
        visual = mediaInput(content.sticker);
    }
    const sound = await prepareSound(audio, audioOptions, options);
    const [sticker, soundMessage] = await Promise.all([
        prepareWAMessageMedia({ sticker: visual, isAnimated, ...stickerOptions }, options),
        prepareWAMessageMedia({ audio: sound.media, ...sound.audioOptions, ptt: false }, options)
    ]);
    sticker.stickerMessage.stickerSentTs ??= Date.now();
    sticker.stickerMessage.audioMessage = soundMessage.audioMessage;
    return { audioStickerMessage: { message: sticker } };
};
