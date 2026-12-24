/* Lyndrā-Blanys. Attribution and license terms: see LICENSE and NOTICE.md. */
export function useSingleFileAuthState(fileName: any): Promise<{
    state: {
        creds: any;
        keys: {
            get: (type: any, ids: any) => {};
            set: (data: any) => void;
        };
    };
    /** writes the credentials and waits until everything is on disk */
    saveCreds: () => Promise<void>;
    /** write pending changes now; rejects if an earlier background write failed */
    flush: () => Promise<void>;
    /** flush and release the cache */
    close: () => Promise<void>;
}>;
