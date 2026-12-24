import type { BrowsersMap } from '../Types/index.js';
/**
 * Picks the identity from the OS the bot runs on. A browser name or OS version that looks wrong falls back to a
 * known-good value instead of being sent as is. On Termux (`android`) this yields an Android identity, which
 * makes the connection use the Android client path.
 */
export declare const appropriateBrowser: (browser: string, osPlatform?: string, osRelease?: string) => [string, string, string];
export declare const Browsers: BrowsersMap;
export declare const getPlatformId: (browser: string) => string;
//# sourceMappingURL=browser-utils.d.ts.map