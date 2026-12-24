/* Lyndrā-Blanys. Attribution and license terms: see LICENSE and NOTICE.md. */
import { isUsernamePin } from './username.js';

const text = value => (typeof value === 'string' && value.trim().length ? value.trim() : null);

/** `123` becomes `123@lid`, a full jid stays as it is */
export const normalizeUsernameJid = jid => {
    const value = text(jid);
    if (!value) {
        return null;
    }
    return value.includes('@') ? value : `${value}@lid`;
};

const blank = operation => ({
    operation, id: null, username: null, displayName: null, state: null, pin: null, context: null, hash: null, self: false, hasInfo: false
});

/** Turns the data of a username w:mex notification into one flat object, or null when the payload is missing. */
export const parseUsernameNotification = (operation, data) => {
    if (!data || typeof data !== 'object') {
        return null;
    }
    if (operation === 'UsernameSetNotification') {
        const payload = data.xwa2_notify_username_on_change;
        const id = normalizeUsernameJid(payload?.lid);
        return id ? { ...blank(operation), id, username: text(payload?.username), hasInfo: true } : null;
    }
    if (operation === 'UsernameDeleteNotification') {
        const payload = data.xwa2_notify_username_delete;
        const id = normalizeUsernameJid(payload?.lid);
        return id ? { ...blank(operation), id, displayName: text(payload?.display_name), hasInfo: true } : null;
    }
    if (operation === 'UsernameUpdateNotification') {
        const hash = text(data.xwa2_notify_username_on_update_side_sub?.hash);
        return hash ? { ...blank(operation), hash } : null;
    }
    if (operation === 'AccountSyncUsernameNotification') {
        const payload = data.xwa2_notify_wa_user;
        const id = normalizeUsernameJid(payload?.lid_jid);
        if (!id) {
            return null;
        }
        const info = payload?.username_info ?? null;
        const pin = text(info?.pin);
        return {
            ...blank(operation),
            id,
            username: text(info?.username),
            state: text(info?.state),
            pin: pin && isUsernamePin(pin) ? pin : null,
            context: text(info?.context),
            self: true,
            hasInfo: !!info
        };
    }
    return null;
};
