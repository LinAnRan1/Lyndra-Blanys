// Lyndrā-Blanys: opt-in view-once capture built into the socket (`viewOnceCache: true`).
// Every view-once message that arrives is read and kept right away (WhatsApp strips the media info from
// quoted copies, so replying to the message later cannot be downloaded). Read it back with
// `sock.readViewOnce(...)` or resend it with `sock.sendRvo(...)`.
import { Boom } from '@hapi/boom';
import { ViewOnceExtractor, isViewOnceStub, getViewOnce, mediaIdentityOf } from './view-once.js';
import { onRawMessage } from './raw-tap.js';
import { getLoginIdentity } from './login-identity.js';

const MAX_NOTES = 200;

/** accepts an id, `{ chat, id }`, `{ key: { remoteJid, id } }` or a serialized message with `quoted` / `contextInfo.stanzaId` */
export const viewOnceIdOf = ref => {
    if (!ref) {
        return null;
    }
    if (typeof ref === 'string') {
        return ref;
    }
    // a message that REPLIES to the view-once carries its own id too; the id we want is the one it quotes
    return ref.quoted?.id
        || ref.quoted?.key?.id
        || ref.contextInfo?.stanzaId
        || ref.msg?.contextInfo?.stanzaId
        || ref.message?.extendedTextMessage?.contextInfo?.stanzaId
        || ref.stanzaId
        || ref.id
        || ref.key?.id
        || null;
};

/**
 * @param {object} sock a socket (needs `ev`, and `sendMessage` for `sendRvo`)
 * @param {object} [config] the socket config; reads `viewOnceCache` (`true` or `{ ttl, maxEntries, onCache, onStub, download }`)
 */
export const bindViewOnce = (sock, config = {}) => {
    const option = config.viewOnceCache;
    if (!option) {
        // capture is off: the members exist anyway so a call explains what to turn on instead of "is not a function"
        const off = () => Promise.reject(new Boom('view-once capture is off: set `viewOnceCache: true` in the socket config and restart the bot (only view-once messages received afterwards can be read)', { statusCode: 501 }));
        for (const name of ['readViewOnce', 'sendRvo', 'sendrvo', 'rvo']) {
            if (typeof sock[name] !== 'function') {
                sock[name] = off;
            }
        }
        if (typeof sock.rvoInfo !== 'function') {
            sock.rvoInfo = () => ({ enabled: false, loginAs: getLoginIdentity(), hint: 'set `viewOnceCache: true` in the socket config and restart' });
        }
        return undefined;
    }
    const opts = option === true ? {} : option;
    const extractor = new ViewOnceExtractor({
        ttl: opts.ttl ?? 60 * 60 * 1000,
        maxEntries: opts.maxEntries ?? 50,
        thumbnailFallback: opts.thumbnailFallback,
        reupload: message => sock.updateMediaMessage(message),
        ...(opts.download ? { download: opts.download } : {})
    });
    // When the server sends only an empty placeholder (`<unavailable type="view_once">`), ask the phone to send it
    // again (peer data operation, `placeholderResend`). Off with `placeholderResend: false`.
    const debug = (event, data) => {
        try {
            opts.onDebug?.(event, data);
        }
        catch { }
    };
    const resendEnabled = opts.placeholderResend !== false && typeof sock.requestPlaceholderResend === 'function';
    const resendWaitMs = opts.resendTimeoutMs ?? 15_000;
    const stats = { captured: 0, stubs: 0, resendRequested: 0, resendAnswered: 0, failed: 0, lastStubAt: null, lastCapturedAt: null };
    const keyById = new Map(); // id -> chat jid the extractor stored it under
    const aliasById = new Map(); // id we were asked about -> id the resent message really has
    const resendByRequest = new Map(); // peer-data request id -> original message id
    const waiters = new Map(); // id -> callbacks waiting for a resend to land
    const pending = new Map(); // id -> promise while the media is still downloading
    const notes = new Map(); // id -> 'stub' | error message
    const note = (id, value) => {
        notes.delete(id);
        notes.set(id, value);
        while (notes.size > MAX_NOTES) {
            notes.delete(notes.keys().next().value);
        }
    };
    const settle = id => {
        for (const fn of waiters.get(id) || []) {
            fn();
        }
        waiters.delete(id);
    };
    const requestResend = msg => {
        const id = msg.key.id;
        const cleanKey = { remoteJid: msg.key.remoteJid, fromMe: false, id, participant: msg.key.participant };
        const msgData = {
            key: msg.key,
            messageTimestamp: msg.messageTimestamp,
            pushName: msg.pushName,
            participant: msg.participant,
            verifiedBizName: msg.verifiedBizName
        };
        return Promise.resolve(sock.requestPlaceholderResend(cleanKey, msgData))
            .then(requestId => {
            stats.resendRequested++;
            debug('resend-requested', { id, requestId: requestId || null });
            if (requestId && requestId !== 'RESOLVED') {
                resendByRequest.set(requestId, id);
                while (resendByRequest.size > MAX_NOTES) {
                    resendByRequest.delete(resendByRequest.keys().next().value);
                }
            }
        })
            .catch(error => {
            debug('resend-failed', { id, error: error?.message || String(error) });
            note(id, `stub: resend request failed (${error?.message || error})`);
        });
    };
    const store = (msg, originalId, forceViewOnce) => {
        const id = msg.key.id;
        const target = forceViewOnce ? { ...msg, key: { ...msg.key, isViewOnce: true } } : msg;
        const job = extractor.cacheIncoming(target)
            .then(result => {
            keyById.set(id, msg.key.remoteJid);
            if (originalId && originalId !== id) {
                aliasById.set(originalId, id);
                keyById.set(originalId, msg.key.remoteJid);
            }
            notes.delete(originalId || id);
            stats.captured++;
            stats.lastCapturedAt = Date.now();
            opts.onCache?.(msg, result);
            settle(originalId || id);
        })
            .catch(error => {
            stats.failed++;
            note(originalId || id, error?.message || String(error));
        })
            .finally(() => pending.delete(originalId || id));
        pending.set(originalId || id, job);
    };
    const handle = (msg, requestId) => {
        const id = msg?.key?.id;
        if (!id || msg.key.fromMe) {
            return;
        }
        const original = requestId ? resendByRequest.get(requestId) : undefined;
        if (requestId) {
            stats.resendAnswered++;
            debug('resend-answer', { id, requestId, known: !!original, hasContent: !!msg.message });
        }
        if (original && msg.message) {
            // the phone sent the content we asked for: it is a view-once by definition, even if the wrapper is gone
            store(msg, original, true);
            return;
        }
        if (isViewOnceStub(msg) || (msg.key.isViewOnce && !msg.message)) {
            note(id, 'stub');
            stats.stubs++;
            stats.lastStubAt = Date.now();
            opts.onStub?.(msg);
            if (resendEnabled && !original) {
                requestResend(msg);
            }
            return;
        }
        if (!extractor.isViewOnce(msg)) {
            return;
        }
        store(msg);
    };
    sock.ev.on('messages.upsert', ({ messages, requestId }) => {
        for (const msg of messages || []) {
            try {
                handle(msg, requestId);
            }
            catch (error) {
                note(msg?.key?.id || 'unknown', error?.message || String(error));
            }
        }
    });
    // Snapshot of every freshly decoded view-once, taken before anything else touches it (the decoder merges it into the
    // message that is later upserted). Used when the upserted copy lost its media info: capture then runs from the snapshot.
    const rawById = new Map();
    onRawMessage((key, message) => {
        if (!key?.id || key.fromMe || !extractor.isViewOnce({ key, message })) {
            return;
        }
        const snapshot = JSON.parse(JSON.stringify(message, (_k, v) => (v instanceof Uint8Array ? { type: 'Buffer', data: Array.from(v) } : v)));
        rawById.delete(key.id);
        rawById.set(key.id, { key: { ...key }, message: snapshot });
        while (rawById.size > MAX_NOTES) {
            rawById.delete(rawById.keys().next().value);
        }
    });
    /** the quoted preview of a reply, if the reply carries one */
    const quotedPreviewOf = ref => ref?.quoted?.fakeObj?.message || ref?.quoted?.message || ref?.contextInfo?.quotedMessage
        || ref?.msg?.contextInfo?.quotedMessage || ref?.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    /** match a quoted preview to a saved copy: by media sha256, then by thumbnail hash, then (opt-in) the newest of that kind in the chat */
    const lookupByPreview = (ref, chat) => {
        const preview = quotedPreviewOf(ref);
        if (!preview) {
            return null;
        }
        const { sha, thumbHash, kind } = mediaIdentityOf(preview);
        const bySha = sha && extractor.find(entry => entry.sha === sha);
        if (bySha) {
            return bySha;
        }
        const byThumb = thumbHash && extractor.find(entry => entry.thumbHash === thumbHash);
        if (byThumb) {
            return byThumb;
        }
        if (opts.recentFallback && kind) {
            const jid = chat || ref?.chat || ref?.quoted?.chat || ref?.key?.remoteJid;
            return extractor.find(entry => (entry.originalType || entry.mediaType) === kind && (!jid || entry.chat === jid));
        }
        return null;
    };
    /** the saved content of a captured view-once (waits for a download that is still running) */
    const readViewOnce = async (ref, chat) => {
        const id = viewOnceIdOf(ref);
        if (!id) {
            // no id at all, but a quoted preview may still match a saved copy by hash
            await Promise.all(pending.values());
            const byPreview = lookupByPreview(ref, chat);
            if (byPreview) {
                return byPreview;
            }
            throw new Boom('no message id: pass the id, { chat, id }, or a message that replies to the view-once', { statusCode: 400 });
        }
        await pending.get(id);
        const lookup = () => {
            const realId = aliasById.get(id) || id;
            const remoteJid = keyById.get(realId) || keyById.get(id) || chat || ref?.chat || ref?.key?.remoteJid;
            return remoteJid ? extractor.get({ key: { remoteJid, id: realId } }) : null;
        };
        let entry = lookup();
        if (!entry && rawById.has(id) && !notes.has(id)) {
            // the upserted copy never made it into the cache, but the decoder snapshot is there
            const raw = rawById.get(id);
            await extractor.cacheIncoming({ key: { ...raw.key, isViewOnce: true }, message: raw.message })
                .then(result => {
                if (result) {
                    keyById.set(id, raw.key.remoteJid);
                    entry = lookup();
                }
            })
                .catch(error => note(id, error?.message || String(error)));
        }
        if (!entry) {
            await Promise.all(pending.values()); // a capture that is still downloading may be the one the preview points to
            entry = lookupByPreview(ref, chat);
        }
        if (!entry && resendEnabled && !notes.has(id) && !pending.has(id)) {
            // never seen (it arrived before capture was on, or the capture missed it): ask the phone for a copy now
            const jid = chat || ref?.chat || ref?.key?.remoteJid || ref?.quoted?.chat || ref?.quoted?.key?.remoteJid;
            const participant = ref?.quoted?.sender || ref?.quoted?.participant || ref?.quoted?.key?.participant
                || ref?.contextInfo?.participant || ref?.msg?.contextInfo?.participant;
            if (jid) {
                note(id, 'stub: requested on demand');
                await requestResend({ key: { remoteJid: jid, fromMe: false, id, participant } });
            }
        }
        if (!entry && resendEnabled && notes.get(id)?.startsWith('stub') && resendWaitMs > 0) {
            // an empty placeholder arrived and the phone was asked to resend it: give it a moment
            await new Promise(resolve => {
                const timer = setTimeout(resolve, resendWaitMs);
                const list = waiters.get(id) || [];
                list.push(() => { clearTimeout(timer); resolve(); });
                waiters.set(id, list);
            });
            await pending.get(id);
            entry = lookup();
            if (!entry) {
                debug('resend-timeout', { id, waitedMs: resendWaitMs });
            }
        }
        if (entry) {
            return entry;
        }
        const reason = notes.get(id);
        if (reason?.startsWith('stub')) {
            throw new Boom(resendEnabled
                ? 'no copy of this view-once was captured and the phone did not send the content again in time (is the phone online and does it still have the message?)'
                : 'the server did not deliver the content of this view-once to this device (web identity?); use an Android browser identity or enable placeholderResend', { statusCode: 424 });
        }
        if (reason) {
            throw new Boom(`view-once could not be saved: ${reason}`, { statusCode: 422 });
        }
        throw new Boom('this view-once was not captured: only ones that arrived after the socket started (and have not expired) can be read', { statusCode: 404 });
    };
    /** read a captured view-once and send it to `jid` (`options` go to sendMessage, e.g. `{ quoted }`) */
    const sendRvo = async (jid, ref, options = {}) => {
        const entry = await readViewOnce(ref, options.chat);
        const { chat: _ignored, ...sendOptions } = options;
        let content;
        if (entry.mediaType === 'text') {
            content = { text: entry.text };
        }
        else if (entry.thumbnailOnly) {
            // the full media could not be downloaded: send the preview picture and say why
            const note = `thumbnail only (${entry.originalType || 'media'} could not be downloaded: ${entry.error || 'unknown'})`;
            content = { image: entry.buffer, mimetype: 'image/jpeg', caption: entry.caption ? `${entry.caption}\n\n${note}` : note };
        }
        else if (entry.mediaType === 'audio') {
            content = { audio: entry.buffer, mimetype: entry.mimetype, ptt: !!entry.ptt };
        }
        else {
            content = { [entry.mediaType]: entry.buffer, mimetype: entry.mimetype, caption: entry.caption || undefined, ...(entry.ptv ? { ptv: true } : {}) };
        }
        return sock.sendMessage(jid, content, sendOptions);
    };
    /**
     * Shortcut: `sock.rvo(m)` reads the view-once that `m` replies to and sends it back to the same chat, quoting `m`.
     * `options.to` sends it somewhere else (an owner, a log chat), `options.quoted` / `options.chat` override the defaults.
     */
    const rvo = (ref, options = {}) => {
        const { to, ...rest } = options;
        const chat = rest.chat || ref?.chat || ref?.key?.remoteJid;
        const target = to || chat;
        if (!target) {
            return Promise.reject(new Boom('no chat to send to: pass options.to, or a message that has a chat', { statusCode: 400 }));
        }
        const quoted = 'quoted' in rest ? rest.quoted : (!to && ref?.key ? ref : undefined);
        return sendRvo(target, ref, { ...rest, chat, quoted });
    };
    /** what the capture has seen so far and which identity the last login used (for finding out why a view-once does not arrive) */
    const rvoInfo = () => ({
        enabled: true,
        loginAs: getLoginIdentity(),
        placeholderResend: resendEnabled,
        cached: extractor.size,
        ...stats
    });
    return Object.assign(sock, { viewOnce: extractor, readViewOnce, sendRvo, sendrvo: sendRvo, rvo, rvoInfo });
};
