import { Mutex } from 'async-mutex';
import { randomBytes } from 'crypto';
import { chmod, mkdir, readFile, rename, stat, unlink, writeFile } from 'fs/promises';
import { join } from 'path';
import { proto } from '../../WAProto/index.js';
import { initAuthCreds } from './auth-utils.js';
import { BufferJSON } from './generics.js';
// We need to lock files due to the fact that we are using async functions to read and write files
// https://github.com/WhiskeySockets/Baileys/issues/794
// https://github.com/nodejs/node/issues/26338
// Use a Map to store mutexes for each file path
const fileLocks = new Map();
/** how many auth files currently hold a write lock (useful to confirm nothing is stuck) */
export const countAuthFileLocks = () => fileLocks.size;
// Get or create a mutex for a specific file path
const getFileLock = (path) => {
    let mutex = fileLocks.get(path);
    if (!mutex) {
        mutex = new Mutex();
        fileLocks.set(path, mutex);
    }
    return mutex;
};
/**
 * stores the full authentication state in a single folder.
 * Far more efficient than singlefileauthstate
 *
 * Again, I wouldn't endorse this for any production level use other than perhaps a bot.
 * Would recommend writing an auth state for use with a proper SQL or No-SQL DB
 * */
export const useMultiFileAuthState = async (folder) => {
    // write to a temporary file and rename, so a crash never leaves a half-written auth file
    const writeFileAtomic = async (filePath, data) => {
        const tempPath = `${filePath}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
        try {
            await writeFile(tempPath, data, { mode: 0o600 });
            await rename(tempPath, filePath);
        }
        catch (error) {
            await unlink(tempPath).catch(() => { });
            throw error;
        }
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const writeData = async (data, file) => {
        const filePath = join(folder, fixFileName(file));
        const mutex = getFileLock(filePath);
        return mutex.acquire().then(async (release) => {
            try {
                await writeFileAtomic(filePath, JSON.stringify(data, BufferJSON.replacer));
            }
            finally {
                release();
            }
        });
    };
    /**
     * a missing file is `null`. An unreadable or corrupt file throws when `strict` (the credentials, so a damaged
     * creds.json is never replaced by a brand new identity), and is treated as missing otherwise (a Signal key
     * file, which the retry flow rebuilds for that device only).
     */
    const readData = async (file, strict = false) => {
        const filePath = join(folder, fixFileName(file));
        const mutex = getFileLock(filePath);
        return mutex.acquire().then(async (release) => {
            try {
                const data = await readFile(filePath, { encoding: 'utf-8' });
                return JSON.parse(data, BufferJSON.reviver);
            }
            catch (error) {
                if (error?.code === 'ENOENT' || !strict) {
                    return null;
                }
                throw Object.assign(new Error(`failed to read auth file ${filePath}: ${error.message}`), { cause: error });
            }
            finally {
                release();
            }
        });
    };
    const removeData = async (file) => {
        const filePath = join(folder, fixFileName(file));
        const mutex = getFileLock(filePath);
        return mutex.acquire().then(async (release) => {
            try {
                await unlink(filePath);
            }
            catch (error) {
                if (error?.code !== 'ENOENT') {
                    throw error;
                }
            }
            finally {
                release();
            }
        });
    };
    const folderInfo = await stat(folder).catch(error => {
        if (error?.code === 'ENOENT') {
            return null;
        }
        throw error;
    });
    if (folderInfo) {
        if (!folderInfo.isDirectory()) {
            throw new Error(`found something that is not a directory at ${folder}, either delete it or specify a different location`);
        }
    }
    else {
        await mkdir(folder, { recursive: true, mode: 0o700 });
    }
    await chmod(folder, 0o700).catch(() => { });
    const fixFileName = (file) => file?.replace(/\//g, '__')?.replace(/:/g, '-');
    const creds = (await readData('creds.json', true)) || initAuthCreds();
    return {
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    const data = {};
                    await Promise.all(ids.map(async (id) => {
                        let value = await readData(`${type}-${id}.json`);
                        if (type === 'app-state-sync-key' && value) {
                            value = proto.Message.AppStateSyncKeyData.fromObject(value);
                        }
                        data[id] = value;
                    }));
                    return data;
                },
                set: async (data) => {
                    const tasks = [];
                    for (const category in data) {
                        for (const id in data[category]) {
                            const value = data[category][id];
                            const file = `${category}-${id}.json`;
                            tasks.push(value !== null && value !== undefined ? writeData(value, file) : removeData(file));
                        }
                    }
                    await Promise.all(tasks);
                }
            }
        },
        saveCreds: async () => {
            return writeData(creds, 'creds.json');
        }
    };
};
//# sourceMappingURL=use-multi-file-auth-state.js.map