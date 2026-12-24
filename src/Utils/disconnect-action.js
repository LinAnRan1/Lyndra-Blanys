import { DisconnectReason } from '../Types/index.js';
/**
 * Turns the `lastDisconnect` of a `connection.update` event into what a bot should do next.
 * It never deletes anything itself; `clearSession` only says the saved login is no longer valid.
 *
 * Code 500 (`badSession`) is also what the socket reports for a close it could not classify, so it does not
 * mean the local files are corrupt: it is not retried in a loop, and the session is not wiped for it.
 */
export const getDisconnectAction = (lastDisconnect, options = {}) => {
    const { attempt = 0, baseDelayMs = 3000, maxDelayMs = 60000, maxAttempts = 8 } = options;
    const error = lastDisconnect?.error;
    const code = Number(error?.output?.statusCode ?? error?.data?.statusCode ?? 0) || undefined;
    const base = { code, message: error?.message, reconnect: false, clearSession: false, delayMs: 0, reason: 'unknown' };
    switch (code) {
        case DisconnectReason.loggedOut:
            return { ...base, clearSession: true, reason: 'logged out: pair again' };
        case DisconnectReason.badSession:
            return { ...base, reason: 'bad session: closed by the server or unreadable login, read the error before wiping the session' };
        case DisconnectReason.connectionReplaced:
            return { ...base, reason: 'another instance is using this session' };
        case DisconnectReason.forbidden:
            return { ...base, reason: 'forbidden: the account or device was refused' };
        case DisconnectReason.multideviceMismatch:
            return { ...base, reason: 'multi-device mismatch: pair again' };
        case DisconnectReason.restartRequired:
            return { ...base, reconnect: true, reason: 'restart required (normal right after pairing)' };
        default: {
            if (attempt >= maxAttempts) {
                return { ...base, reason: `gave up after ${attempt} reconnect attempts` };
            }
            const delayMs = Math.min(maxDelayMs, baseDelayMs * 2 ** Math.max(0, attempt));
            return { ...base, reconnect: true, delayMs, reason: 'connection dropped: retry with backoff' };
        }
    }
};
