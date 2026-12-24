// Lyndrā-Blanys: `sock.upswgc` posts a status to one group, several groups or every group the account is in.
// Media can come straight from a message (`from: m` takes the media of `m`, or of the message it replies to),
// audio is turned into a proper voice note first, and each group gets its own result so one failure does not stop the rest.
import { Boom } from '@hapi/boom';
import { downloadMediaMessage, normalizeMessageContent } from './messages.js';
import { VOICE_NOTE_MIMETYPE, ensureVoiceNoteMedia, isOggOpus } from './voice-note.js';

const MEDIA_KINDS = ['image', 'video', 'audio'];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const isGroup = jid => typeof jid === 'string' && jid.endsWith('@g.us');

/** the media message (and its key) that `ref` carries itself or replies to; own media wins over the quoted one */
export const findStatusSource = ref => {
    const own = ref?.message ? normalizeMessageContent(ref.message) : null;
    const hasMedia = content => content && MEDIA_KINDS.some(kind => content[`${kind}Message`]);
    if (hasMedia(own)) {
        return { key: ref.key, message: own };
    }
    const quoted = ref?.quoted;
    const ctx = ref?.msg?.contextInfo || own?.extendedTextMessage?.contextInfo || ref?.contextInfo
        || Object.values(own || {}).find(v => v?.contextInfo?.quotedMessage)?.contextInfo;
    const candidates = [
        quoted?.fakeObj,
        quoted?.message && { key: quoted.key || { remoteJid: ref?.chat || ref?.key?.remoteJid, id: quoted.id || ctx?.stanzaId, participant: quoted.sender || ctx?.participant, fromMe: false }, message: quoted.message },
        ctx?.quotedMessage && { key: { remoteJid: ref?.chat || ref?.key?.remoteJid, id: ctx.stanzaId, participant: ctx.participant, fromMe: false }, message: ctx.quotedMessage }
    ];
    for (const candidate of candidates) {
        const content = candidate?.message ? normalizeMessageContent(candidate.message) : null;
        if (hasMedia(content)) {
            return { key: candidate.key, message: content };
        }
    }
    return null;
};

/** turn `content` (with an optional `from` message) into something `sendMessage` can post as a group status */
export const resolveStatusContent = async (sock, content, options = {}) => {
    const { from, ...rest } = typeof content === 'string' ? { text: content } : content || {};
    let result = { ...rest };
    if (from) {
        const source = findStatusSource(from);
        if (!source) {
            if (!result.text && !MEDIA_KINDS.some(kind => result[kind])) {
                throw new Boom('no media found: send or reply to an image, video or audio (or give `text`)', { statusCode: 400 });
            }
        }
        else {
            const kind = MEDIA_KINDS.find(k => source.message[`${k}Message`]);
            const node = source.message[`${kind}Message`];
            const download = options.download || (message => downloadMediaMessage(message, 'buffer', {}, { logger: sock.logger, reuploadRequest: sock.updateMediaMessage }));
            const buffer = await download(source);
            if (!buffer?.length) {
                throw new Boom('could not download the media', { statusCode: 424 });
            }
            const caption = result.caption ?? result.text ?? node.caption ?? '';
            delete result.text;
            result = kind === 'image' ? { ...result, image: buffer, caption }
                : kind === 'video' ? { ...result, video: buffer, caption }
                    : { ...result, audio: buffer };
        }
    }
    if (result.audio) {
        // always a voice note: Ogg/Opus bytes are kept, anything else is converted (needs ffmpeg), and the flags are set for the sender
        const audio = await ensureVoiceNoteMedia(result.audio, { logger: sock.logger });
        const converted = Buffer.isBuffer(audio) && isOggOpus(audio);
        result = { ...result, audio, ptt: true, mimetype: converted ? VOICE_NOTE_MIMETYPE : (result.mimetype || VOICE_NOTE_MIMETYPE) };
        delete result.caption;
    }
    if (!result.text && !MEDIA_KINDS.some(kind => result[kind])) {
        throw new Boom('nothing to post: give `text`, `image`, `video`, `audio` or `from`', { statusCode: 400 });
    }
    return result;
};

/**
 * Post a status to groups.
 * @param target a group jid, an array of group jids, or `'all'` for every group the account is in
 * @param content a string, or `{ text }`, `{ image, caption }`, `{ video, caption }`, `{ audio }` (always sent as a voice note) or `{ from: m, text? }`
 * @param options `delayMs` between groups (1500), `style` (`{ backgroundColor, textColor, font }`), `exclude` (jids to skip),
 *   `onProgress({ jid, ok, index, total, error })`, `download` (override how `from` media is fetched)
 * @returns `{ total, sent, failed, results: [{ jid, ok, error? }] }`
 */
export const upswgc = async (sock, target, content, options = {}) => {
    let jids;
    if (target === 'all') {
        const groups = await sock.groupFetchAllParticipating();
        jids = Object.keys(groups || {});
    }
    else {
        jids = (Array.isArray(target) ? target : [target]).filter(Boolean);
    }
    const exclude = new Set(options.exclude || []);
    jids = [...new Set(jids)].filter(jid => !exclude.has(jid));
    const bad = jids.find(jid => !isGroup(jid));
    if (bad) {
        throw new Boom(`not a group jid: ${bad}`, { statusCode: 400 });
    }
    if (!jids.length) {
        throw new Boom('no group to post to', { statusCode: 400 });
    }
    const resolved = await resolveStatusContent(sock, content, options);
    const delayMs = options.delayMs ?? 1500;
    const results = [];
    for (const [index, jid] of jids.entries()) {
        let entry;
        try {
            await sock.sendMessage(jid, { ...resolved, groupStatus: true }, options.style || {});
            entry = { jid, ok: true };
        }
        catch (error) {
            entry = { jid, ok: false, error: error?.message || String(error) };
        }
        results.push(entry);
        try {
            options.onProgress?.({ ...entry, index, total: jids.length });
        }
        catch { }
        if (delayMs > 0 && index < jids.length - 1) {
            await sleep(delayMs);
        }
    }
    const sent = results.filter(r => r.ok).length;
    return { total: results.length, sent, failed: results.length - sent, results };
};

/** adds `sock.upswgc(target, content, options)` (the existing `sock.sendGroupStatus` / `sock.swgc` are left alone) */
export const bindGroupStatus = sock => {
    sock.upswgc = (target, content, options) => upswgc(sock, target, content, options);
    return sock;
};
