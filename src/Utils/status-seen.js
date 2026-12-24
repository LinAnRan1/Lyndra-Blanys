// Lyndrā-Blanys: mark contact statuses as seen, react to them and optionally do both automatically (`autoStatus`).
import { STORIES_JID, jidNormalizedUser } from '../WABinary/index.js';
import { getContentType } from './messages.js';

const SKIPPED_TYPES = new Set(['protocolMessage', 'reactionMessage', 'senderKeyDistributionMessage']);
const DAY_MS = 24 * 3600 * 1000;
const MAX_ACKS = 300;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// server acks of messages we sent, so a rejected reaction route (for instance error 479) is reported instead of assumed
const ackBooks = new WeakMap();
const ackBookOf = sock => {
    let book = ackBooks.get(sock);
    if (!book) {
        book = new Map();
        ackBooks.set(sock, book);
        sock.ws?.on?.('CB:ack,class:message', node => {
            const id = node?.attrs?.id;
            if (id) {
                book.set(id, node.attrs);
                while (book.size > MAX_ACKS) {
                    book.delete(book.keys().next().value);
                }
            }
        });
    }
    return book;
};

const statusKeyOf = key => {
    if (!key?.id) {
        throw new Error('a status message key with an id is required');
    }
    return {
        remoteJid: STORIES_JID,
        id: key.id,
        participant: key.participant,
        ...(key.participantAlt ? { participantAlt: key.participantAlt } : {}),
        fromMe: !!key.fromMe
    };
};

/** whether a message is a status from someone else that can be viewed or reacted to (not a reaction / protocol message, not older than `maxAgeSec`) */
export const isStatusMessage = (msg, { maxAgeSec = 24 * 3600 } = {}) => {
    const key = msg?.key;
    if (!key || key.fromMe || key.remoteJid !== STORIES_JID || !key.participant || !msg.message) {
        return false;
    }
    const type = getContentType(msg.message);
    if (!type || SKIPPED_TYPES.has(type)) {
        return false;
    }
    if (maxAgeSec > 0 && msg.messageTimestamp && Date.now() / 1000 - Number(msg.messageTimestamp) > maxAgeSec) {
        return false;
    }
    return true;
};

/** `{ mine, myLid, ownerPn, ownerLid }`: both address forms of the status author (and of this account) when they can be resolved */
export const resolveStatusParticipant = async (sock, key) => {
    const mine = sock?.user?.id ? jidNormalizedUser(sock.user.id) : null;
    const myLid = sock?.user?.lid ? jidNormalizedUser(sock.user.lid) : null;
    const owner = key?.participant ? jidNormalizedUser(key.participant) : '';
    let ownerPn = key?.participantAlt ? jidNormalizedUser(key.participantAlt) : owner.endsWith('@s.whatsapp.net') ? owner : null;
    let ownerLid = owner.endsWith('@lid') ? owner : null;
    try {
        const mapping = sock?.signalRepository?.lidMapping;
        if (!ownerPn && ownerLid && mapping?.getPNForLID) {
            ownerPn = await mapping.getPNForLID(ownerLid);
        }
        if (!ownerLid && ownerPn && mapping?.getLIDForPN) {
            ownerLid = await mapping.getLIDForPN(ownerPn);
        }
        ownerPn = ownerPn ? jidNormalizedUser(ownerPn) : null;
        ownerLid = ownerLid ? jidNormalizedUser(ownerLid) : null;
    }
    catch { }
    return { mine, myLid, owner, ownerPn, ownerLid };
};

/** send read receipts for one or more statuses (keys or full messages) */
export const markStatusSeen = async (sock, keyOrKeys) => {
    if (typeof sock?.readMessages !== 'function') {
        throw new Error('markStatusSeen needs a socket with readMessages');
    }
    const keys = (Array.isArray(keyOrKeys) ? keyOrKeys : [keyOrKeys]).map(item => statusKeyOf(item?.key ?? item));
    if (!keys.length) {
        return { seen: 0, keys };
    }
    await sock.readMessages(keys);
    return { seen: keys.length, keys };
};

/**
 * React to a status. The reaction goes out on every route that applies (DM by LID, DM by phone number, status broadcast by LID and by
 * phone number) and the server's ack of each is checked, so `routes` says which ones were really accepted.
 * `options`: `markSeen` (default true), `ackTimeoutMs` (4000), `throwOnFail` (default true).
 */
export const reactToStatus = async (sock, keyOrMsg, emoji = '💚', options = {}) => {
    if (typeof sock?.sendMessage !== 'function') {
        throw new Error('reactToStatus needs a socket with sendMessage');
    }
    const rawKey = keyOrMsg?.key ?? keyOrMsg;
    const reactKey = statusKeyOf(rawKey);
    const pool = Array.isArray(emoji) ? emoji.filter(Boolean) : [emoji];
    const text = String(pool.length ? pool[Math.floor(Math.random() * pool.length)] : '💚');
    const ackTimeoutMs = options.ackTimeoutMs ?? 4000;
    const book = ackBookOf(sock);
    const { mine, myLid, ownerPn, ownerLid } = await resolveStatusParticipant(sock, rawKey);
    const seen = options.markSeen !== false && sock.readMessages ? sock.readMessages([rawKey]).catch(() => { }) : Promise.resolve();
    const attempt = async (route, to, sendOptions) => {
        try {
            const sent = await sock.sendMessage(to, { react: { text, key: { ...reactKey, fromMe: false } } }, sendOptions);
            const id = sent?.key?.id;
            if (!id) {
                return { route, to, ok: true };
            }
            const deadline = Date.now() + ackTimeoutMs;
            while (Date.now() < deadline) {
                const ack = book.get(id);
                if (ack) {
                    return { route, to, id, ok: !ack.error, ...(ack.error ? { error: ack.error } : {}) };
                }
                await sleep(100);
            }
            return { route, to, id, ok: false, timeout: true };
        }
        catch (error) {
            return { route, to, ok: false, error: error?.message || String(error) };
        }
    };
    const lids = [...new Set([ownerLid, myLid].filter(Boolean))];
    const numbers = [...new Set([ownerPn, mine].filter(Boolean))];
    const plan = [];
    if (ownerLid) {
        plan.push(['dm-lid', ownerLid, {}]);
    }
    if (ownerPn) {
        plan.push(['dm-pn', ownerPn, {}]);
    }
    if (lids.length) {
        plan.push(['broadcast-lid', STORIES_JID, { statusJidList: lids }]);
    }
    if (numbers.length) {
        plan.push(['broadcast-pn', STORIES_JID, { statusJidList: numbers }]);
    }
    if (!plan.length) {
        throw new Error('could not work out where to send the status reaction');
    }
    const [routes] = await Promise.all([Promise.all(plan.map(([route, to, o]) => attempt(route, to, o))), seen]);
    const accepted = routes.filter(r => r.ok).length;
    if (!accepted && options.throwOnFail !== false) {
        const error = new Error('the status reaction was not accepted on any route');
        error.routes = routes;
        throw error;
    }
    return { ok: accepted > 0, accepted, emoji: text, key: reactKey, routes };
};

/**
 * Watch incoming statuses and view and/or react to them: random short delay, limited concurrency, no repeats, bounded queue.
 * Options: `view` (true), `react` (false), `emojis` (['💚']), `delayRangeMs` ([200, 700]), `concurrency` (3), `maxQueue` (100),
 * `maxAgeSec` (86400), `dedupMax` (1000), `ackTimeoutMs`, `onSeen(msg)`, `onReact(msg, result)`, `onError(error, msg)`.
 * Returns `{ stop(), seenCount, reactCount, queueSize, config }`.
 */
export const createAutoStatusHandler = (sock, options = {}) => {
    if (!sock?.ev?.on) {
        throw new Error('createAutoStatusHandler needs a socket with ev');
    }
    const cfg = {
        view: options.view !== false,
        react: !!options.react,
        emojis: Array.isArray(options.emojis) && options.emojis.length ? options.emojis : ['💚'],
        delayRangeMs: Array.isArray(options.delayRangeMs) ? options.delayRangeMs : [200, 700],
        concurrency: Math.max(1, options.concurrency ?? 3),
        maxQueue: Math.max(1, options.maxQueue ?? 100),
        maxAgeSec: options.maxAgeSec ?? 24 * 3600,
        dedupMax: Math.max(10, options.dedupMax ?? 1000),
        ackTimeoutMs: options.ackTimeoutMs ?? 4000
    };
    const done = new Map(); // status id -> expiry
    const queue = [];
    let active = 0;
    let stopped = false;
    let seenCount = 0;
    let reactCount = 0;
    const handled = id => {
        const expiry = done.get(id);
        if (expiry && expiry < Date.now()) {
            done.delete(id);
            return false;
        }
        return !!expiry;
    };
    const remember = id => {
        done.delete(id);
        while (done.size >= cfg.dedupMax) {
            done.delete(done.keys().next().value);
        }
        done.set(id, Date.now() + DAY_MS);
    };
    const pump = () => {
        while (!stopped && active < cfg.concurrency && queue.length) {
            active++;
            queue.shift()().finally(() => {
                active--;
                pump();
            });
        }
    };
    const job = msg => async () => {
        try {
            const [min, max] = cfg.delayRangeMs;
            const wait = min + Math.random() * Math.max(0, max - min);
            if (wait > 0) {
                await sleep(wait);
            }
            if (stopped) {
                return;
            }
            const tasks = [];
            if (cfg.view) {
                tasks.push(markStatusSeen(sock, msg.key).then(() => {
                    seenCount++;
                    options.onSeen?.(msg);
                }));
            }
            if (cfg.react) {
                tasks.push(reactToStatus(sock, msg.key, cfg.emojis, { markSeen: !cfg.view, ackTimeoutMs: cfg.ackTimeoutMs }).then(result => {
                    reactCount++;
                    options.onReact?.(msg, result);
                }));
            }
            for (const result of await Promise.allSettled(tasks)) {
                if (result.status === 'rejected') {
                    options.onError?.(result.reason, msg);
                }
            }
        }
        catch (error) {
            options.onError?.(error, msg);
        }
    };
    const onUpsert = ({ messages }) => {
        for (const msg of messages || []) {
            if (stopped || msg?.key?.remoteJid !== STORIES_JID || !isStatusMessage(msg, { maxAgeSec: cfg.maxAgeSec })) {
                continue;
            }
            const id = msg.key.id;
            if (handled(id) || queue.length + active >= cfg.maxQueue) {
                continue;
            }
            remember(id);
            queue.push(job(msg));
            pump();
        }
    };
    ackBookOf(sock);
    sock.ev.on('messages.upsert', onUpsert);
    return {
        stop() {
            stopped = true;
            queue.length = 0;
            sock.ev.off?.('messages.upsert', onUpsert);
        },
        get seenCount() { return seenCount; },
        get reactCount() { return reactCount; },
        get queueSize() { return queue.length + active; },
        get config() { return { ...cfg }; }
    };
};

/** adds `sock.markStatusSeen` / `readStatus`, `sock.statusReact` / `reactStatus`, `sock.enableAutoStatus`, `sock.isStatusMessage`; `config.autoStatus` starts the watcher */
export const bindStatus = (sock, config = {}) => {
    sock.isStatusMessage = isStatusMessage;
    sock.markStatusSeen = keyOrKeys => markStatusSeen(sock, keyOrKeys);
    sock.readStatus = sock.markStatusSeen;
    sock.statusReact = (keyOrMsg, emoji, options) => reactToStatus(sock, keyOrMsg, emoji, options);
    sock.reactStatus = sock.statusReact;
    sock.enableAutoStatus = options => createAutoStatusHandler(sock, options);
    if (config.autoStatus) {
        sock.autoStatusHandler = createAutoStatusHandler(sock, config.autoStatus === true ? { view: true, react: false } : config.autoStatus);
    }
    return sock;
};
