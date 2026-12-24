/** true when either of the first two entries of a browser tuple names Android (`[browser, 'Android', v]` or `['Android', browser, v]`) */
export const isAndroidBrowser = browser => {
    if (!Array.isArray(browser)) {
        return false;
    }
    return [browser[0], browser[1]].some(value => typeof value === 'string' && value.toLowerCase().includes('android'));
};
