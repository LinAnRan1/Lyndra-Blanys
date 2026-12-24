// Lyndrā-Blanys: remembers which identity the last login payload used ('android' | 'web'), for diagnostics (`sock.rvoInfo()`).
let last = 'unknown';
export const setLoginIdentity = value => {
    last = value;
};
export const getLoginIdentity = () => last;
