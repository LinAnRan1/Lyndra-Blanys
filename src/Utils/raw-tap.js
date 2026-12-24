// Lyndrā-Blanys: tiny tap on freshly decoded messages (before anything touches them), used by the view-once capture.
const taps = new Set();
/** subscribe to every decoded message `(key, message)`; returns an unsubscribe function */
export const onRawMessage = fn => {
    taps.add(fn);
    return () => taps.delete(fn);
};
/** called by the decoder; a failing tap never breaks message handling */
export const emitRawMessage = (key, message) => {
    for (const fn of taps) {
        try {
            fn(key, message);
        }
        catch { }
    }
};
