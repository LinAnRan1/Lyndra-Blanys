// Lyndrā-Blanys: read and save view-once photos, videos and voice notes.
import { createHash } from 'node:crypto';
import { Boom } from '@hapi/boom';
import { proto } from '../../WAProto/index.js';
import { downloadContentFromMessage } from './messages-media.js';

const KINDS = ['image', 'video', 'audio'];
const VIEW_ONCE_WRAPPERS = ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension'];
const OTHER_WRAPPERS = ['ephemeralMessage', 'documentWithCaptionMessage', 'editedMessage'];
const toContent = message => (message?.message && !message?.conversation ? message.message : message);

/** a message stored without its content: usually a view-once seen by a web-identity session (stub type CIPHERTEXT) */
export const isViewOnceStub = message =>
    !!message && !message.message && message.messageStubType === proto.WebMessageInfo.StubType.CIPHERTEXT;

/**
 * Describe the photo / video / voice note inside a message, opening view-once, ephemeral and caption wrappers.
 * Returns `null` when there is no such media. `viewOnce` is true when the media was sent as view-once.
 * @param {object} message a WAMessage or a bare `message`
 */
export const getViewOnce = message => {
    const content = toContent(message);
    if (!content) {
        return null;
    }
    let viewOnce = false;
    let cur = content;
    for (let i = 0; i < 8 && cur; i++) {
        const wrapper = VIEW_ONCE_WRAPPERS.find(name => cur[name]?.message);
        if (wrapper) {
            viewOnce = true;
            cur = cur[wrapper].message;
            continue;
        }
        const other = OTHER_WRAPPERS.find(name => cur[name]?.message);
        if (!other) {
            break;
        }
        cur = cur[other].message;
    }
    const inner = cur;
    let type = KINDS.find(kind => inner?.[`${kind}Message`]);
    let ptv = false;
    if (!type && inner?.ptvMessage) {
        // round video note: downloaded like a video
        type = 'video';
        ptv = true;
    }
    if (!type) {
        return null;
    }
    const media = ptv ? inner.ptvMessage : inner[`${type}Message`];
    return { type, media, content: inner, viewOnce: viewOnce || media.viewOnce === true, ...(ptv ? { ptv: true } : {}) };
};

/**
 * Download the media of a view-once (or any photo / video / voice) message.
 * @param {object} message
 * @param {object} [options] same options as downloadContentFromMessage
 * @returns {Promise<{ buffer: Buffer, type: 'image'|'video'|'audio', mimetype?: string, caption?: string, ptt?: boolean, viewOnce: boolean }>}
 */
export const downloadViewOnce = async (message, options = {}) => {
    const found = getViewOnce(message);
    if (!found) {
        throw new Boom(isViewOnceStub(message)
            ? 'only a stub arrived: use an Android browser identity (Browsers.android) so view-once media is delivered'
            : 'no photo, video or voice note in this message', { statusCode: 400 });
    }
    const stream = await downloadContentFromMessage(found.media, found.type, options);
    const chunks = [];
    for await (const chunk of stream) {
        chunks.push(chunk);
    }
    return {
        buffer: Buffer.concat(chunks),
        type: found.type,
        mimetype: found.media.mimetype || undefined,
        caption: found.media.caption || undefined,
        ptt: found.type === 'audio' ? !!found.media.ptt : undefined,
        viewOnce: found.viewOnce
    };
};

const DEFAULT_TTL_MS = 60 * 60 * 1000;
const DEFAULT_MAX_ENTRIES = 200;
const ONE_TIME_WRAPPERS = ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension'];

const unwrapAll = content => {
    let cur = content;
    for (let i = 0; i < 8 && cur; i++) {
        const next = [...ONE_TIME_WRAPPERS, 'ephemeralMessage', 'documentWithCaptionMessage', 'associatedChildMessage', 'editedMessage']
            .find(name => cur[name]?.message);
        if (!next) {
            break;
        }
        cur = cur[next].message;
    }
    return cur;
};

const flaggedViewOnce = value => value === true || value === 1;

const toBuffer = value => {
    if (!value) {
        return undefined;
    }
    if (Buffer.isBuffer(value)) {
        return value;
    }
    if (value instanceof Uint8Array) {
        return Buffer.from(value);
    }
    if (typeof value === 'string') {
        return Buffer.from(value, 'base64');
    }
    if (value.type === 'Buffer' && Array.isArray(value.data)) {
        return Buffer.from(value.data);
    }
    return undefined;
};

const hex = value => toBuffer(value)?.toString('hex') || '';

const hashOf = value => {
    const buf = toBuffer(value);
    return buf?.length ? createHash('sha1').update(buf).digest('hex') : '';
};

/** the sha256 and thumbnail hash of the media inside a (possibly quoted, possibly wrapped) message, if it carries any */
export const mediaIdentityOf = message => {
    const content = unwrapAll(toContent(message));
    const node = content && Object.keys(content).map(k => content[k]).find(v => v && typeof v === 'object' && (v.fileSha256 || v.jpegThumbnail));
    const kind = content && Object.keys(content).find(k => k.endsWith('Message') && content[k] === node);
    return { sha: hex(node?.fileSha256), thumbHash: hashOf(node?.jpegThumbnail), kind: kind?.replace(/Message$/, '') };
};

const keyOf = message => (message?.key?.id ? `${message.key.remoteJid || ''}:${message.key.id}` : null);

const bufferOf = async stream => {
    const chunks = [];
    for await (const chunk of stream) {
        chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
};

/**
 * Keeps view-once content so it can still be read after the original has been opened.
 * Call `cacheIncoming(message)` for every incoming message (it only acts on view-once ones from other people),
 * then `extract(quotedOrStoredMessage)` later. Text view-once messages are returned as `{ mediaType: 'text', text }`.
 * The cache lives in this object (one per socket), expires after `ttl` ms and holds at most `maxEntries` items.
 */
export class ViewOnceExtractor {
    #cache = new Map();
    #ttl;
    #max;
    #download;
    #reupload;
    #thumbnailFallback;

    /**
     * @param {{ ttl?: number, maxEntries?: number, download?: Function, reupload?: Function, thumbnailFallback?: boolean }} [options]
     * `reupload(message)` asks WhatsApp to refresh an expired media URL (a socket's `updateMediaMessage`) and is tried once when the
     * first download fails; with `thumbnailFallback` (default true) a failed download still returns the small preview picture
     * as `{ mediaType: 'image', thumbnailOnly: true, error }`.
     */
    constructor(options = {}) {
        this.#ttl = options.ttl ?? DEFAULT_TTL_MS;
        this.#max = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
        this.#download = options.download || downloadContentFromMessage;
        this.#reupload = options.reupload;
        this.#thumbnailFallback = options.thumbnailFallback !== false;
    }

    async #fetch(message, found) {
        try {
            return await bufferOf(await this.#download(found.media, found.type));
        }
        catch (first) {
            if (typeof this.#reupload !== 'function' || !message?.key?.id) {
                throw first;
            }
            try {
                const node = found.ptv ? 'ptvMessage' : `${found.type}Message`;
                const refreshed = await this.#reupload({ key: message.key, message: { [node]: found.media } });
                const media = getViewOnce(refreshed?.message || refreshed)?.media;
                if (!media) {
                    throw first;
                }
                return await bufferOf(await this.#download(media, found.type));
            }
            catch {
                throw first;
            }
        }
    }

    /** whether a message (full or bare, still wrapped or not) is a view-once one */
    isViewOnce(message) {
        if (!message || typeof message !== 'object') {
            return false;
        }
        if (message.key?.isViewOnce === true || message.isViewOnce === true) {
            return true;
        }
        const found = getViewOnce(message);
        if (found?.viewOnce) {
            return true;
        }
        const content = toContent(message);
        if (ONE_TIME_WRAPPERS.some(name => content?.[name])) {
            return true;
        }
        return flaggedViewOnce(unwrapAll(content)?.extendedTextMessage?.viewOnce);
    }

    async #read(message) {
        const content = unwrapAll(toContent(message));
        const info = {
            sender: message?.sender || message?.key?.participant || null,
            chat: message?.chat || message?.key?.remoteJid || null
        };
        const text = content?.conversation || content?.extendedTextMessage?.text;
        if (text) {
            return { mediaType: 'text', text, ...info };
        }
        const found = getViewOnce(message);
        if (!found) {
            throw new Boom('view-once payload is unavailable or unsupported', { statusCode: 400 });
        }
        if (!found.media.directPath && !found.media.url) {
            throw new Boom('view-once media has no directPath or URL', { statusCode: 400 });
        }
        const sha = hex(found.media.fileSha256);
        const thumbHash = hashOf(found.media.jpegThumbnail);
        const identity = { ...(sha ? { sha } : {}), ...(thumbHash ? { thumbHash } : {}) };
        let buffer;
        try {
            buffer = await this.#fetch(message, found);
        }
        catch (error) {
            const thumb = toBuffer(found.media.jpegThumbnail);
            if (!this.#thumbnailFallback || !thumb?.length) {
                throw error;
            }
            return {
                mediaType: 'image',
                buffer: thumb,
                mimetype: 'image/jpeg',
                caption: found.media.caption || '',
                thumbnailOnly: true,
                originalType: found.type,
                error: error?.message || String(error),
                ...identity,
                ...info
            };
        }
        return {
            mediaType: found.type,
            buffer,
            mimetype: found.media.mimetype || undefined,
            caption: found.media.caption || '',
            ptt: found.type === 'audio' ? !!found.media.ptt : undefined,
            ...(found.ptv ? { ptv: true } : {}),
            ...identity,
            ...info
        };
    }

    /** read and remember an incoming view-once message right away; returns `null` for anything else (and for your own messages) */
    async cacheIncoming(message) {
        if (!this.isViewOnce(message) || message?.key?.fromMe) {
            return null;
        }
        const result = await this.#read(message);
        const key = keyOf(message);
        if (key) {
            this.#cache.delete(key);
            this.#cache.set(key, { ...result, cachedAt: Date.now() });
            while (this.#cache.size > this.#max) {
                this.#cache.delete(this.#cache.keys().next().value);
            }
        }
        return result;
    }

    /** the remembered content of a message, or `null` when unknown or expired */
    get(message) {
        const key = keyOf(message);
        const entry = key ? this.#cache.get(key) : undefined;
        if (!entry) {
            return null;
        }
        if (Date.now() - entry.cachedAt >= this.#ttl) {
            this.#cache.delete(key);
            return null;
        }
        return entry;
    }

    /** the newest remembered item that matches `predicate(entry)`, or `null` (expired ones are skipped) */
    find(predicate) {
        const now = Date.now();
        let found = null;
        for (const entry of this.#cache.values()) {
            if (now - entry.cachedAt < this.#ttl && predicate(entry)) {
                found = entry;
            }
        }
        return found;
    }

    /** the remembered content if there is any, otherwise download it now (only works while WhatsApp still serves the file) */
    async extract(message) {
        const cached = this.get(message);
        if (cached) {
            return cached;
        }
        if (!this.isViewOnce(message)) {
            throw new Boom('message is not view-once', { statusCode: 400 });
        }
        return this.#read(message);
    }

    prune() {
        const now = Date.now();
        for (const [key, entry] of this.#cache) {
            if (now - entry.cachedAt >= this.#ttl) {
                this.#cache.delete(key);
            }
        }
    }

    clear() {
        this.#cache.clear();
    }

    get size() {
        return this.#cache.size;
    }
}

export { ViewOnceExtractor as ExtracViewOnceMessageTYPE };
