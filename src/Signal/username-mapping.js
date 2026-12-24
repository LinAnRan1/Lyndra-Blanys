/* Lyndrā-Blanys. Attribution and license terms: see LICENSE and NOTICE.md. */
import { LRUCache } from 'lru-cache';
import { jidDecode } from '../WABinary/index.js';
import { stripUsernamePrefix, validateUsername } from '../Utils/username.js';

/**
 * Two-way LID <-> username map kept in the session key store (namespace `username-mapping`),
 * the same idea as the LID <-> PN map. Keys are `lid:<user>` and `username:<lowercase name>`.
 */
const NAMESPACE = 'username-mapping';
const MAX_ENTRIES = 20000;
const TTL_MS = 3 * 24 * 60 * 60 * 1000;

const cleanUsername = value => {
    if (typeof value !== 'string') {
        return null;
    }
    const username = stripUsernamePrefix(value).trim();
    return username.length ? username : null;
};

const lidUserOf = jid => {
    if (typeof jid !== 'string') {
        return null;
    }
    const decoded = jidDecode(jid);
    if (!decoded || (decoded.server !== 'lid' && decoded.server !== 'hosted.lid')) {
        return null;
    }
    return decoded.user || null;
};

export class UsernameMappingStore {
    constructor(keys, logger) {
        this.keys = keys;
        this.logger = logger;
        this.mappingCache = new LRUCache({ max: MAX_ENTRIES, ttl: TTL_MS, ttlAutopurge: true, updateAgeOnGet: true });
    }

    /** reads the given keys, cache first, the key store only for what is missing */
    async read(keys) {
        const missing = keys.filter(key => this.mappingCache.get(key) === undefined);
        const stored = missing.length ? (await this.keys.get(NAMESPACE, missing)) || {} : {};
        return key => this.mappingCache.get(key) ?? stored[key];
    }

    async storeUsernameMappings(pairs) {
        if (!Array.isArray(pairs) || !pairs.length) {
            return;
        }
        const wanted = new Map();
        for (const pair of pairs) {
            const lidUser = lidUserOf(pair?.lid);
            const username = cleanUsername(pair?.username);
            if (!lidUser || !username) {
                continue;
            }
            const check = validateUsername(username);
            if (!check.isValid) {
                this.logger?.warn?.({ lid: pair.lid, username, errorType: check.errorType }, 'ignoring invalid username mapping');
                continue;
            }
            wanted.set(lidUser, username);
        }
        if (!wanted.size) {
            return;
        }

        const lookup = new Set();
        for (const [lidUser, username] of wanted) {
            lookup.add(`lid:${lidUser}`);
            lookup.add(`username:${username.toLowerCase()}`);
        }
        const read = await this.read([...lookup]);

        const updates = {};
        for (const [lidUser, username] of wanted) {
            const lower = username.toLowerCase();
            const currentName = read(`lid:${lidUser}`);
            const currentLid = read(`username:${lower}`);
            // the LID changed its username: release the old name
            if (typeof currentName === 'string' && currentName.toLowerCase() !== lower) {
                updates[`username:${currentName.toLowerCase()}`] = null;
            }
            // the username moved to another LID: release the old LID
            if (typeof currentLid === 'string' && currentLid !== lidUser) {
                updates[`lid:${currentLid}`] = null;
            }
            if (currentName === username && currentLid === lidUser) {
                continue;
            }
            updates[`lid:${lidUser}`] = username;
            updates[`username:${lower}`] = lidUser;
        }
        if (!Object.keys(updates).length) {
            return;
        }

        await this.keys.set({ [NAMESPACE]: updates });
        for (const [key, value] of Object.entries(updates)) {
            if (value === null) {
                this.mappingCache.delete(key);
            } else {
                this.mappingCache.set(key, value);
            }
        }
        this.logger?.trace?.({ count: wanted.size }, 'stored username mappings');
    }

    async getLIDsForUsernames(usernames) {
        if (!Array.isArray(usernames) || !usernames.length) {
            return null;
        }
        const asked = new Map();
        for (const value of usernames) {
            const username = cleanUsername(value);
            if (username && !asked.has(username.toLowerCase())) {
                asked.set(username.toLowerCase(), username);
            }
        }
        if (!asked.size) {
            return null;
        }
        const read = await this.read([...asked.keys()].map(lower => `username:${lower}`));
        const found = [];
        for (const [lower, username] of asked) {
            const lidUser = read(`username:${lower}`);
            if (typeof lidUser !== 'string') {
                continue;
            }
            this.mappingCache.set(`username:${lower}`, lidUser);
            found.push({ lid: `${lidUser}@lid`, username });
        }
        return found.length ? found : null;
    }

    async getLIDForUsername(username) {
        return (await this.getLIDsForUsernames([username]))?.[0]?.lid || null;
    }

    async getUsernamesForLIDs(lids) {
        if (!Array.isArray(lids) || !lids.length) {
            return null;
        }
        const users = new Set();
        for (const lid of lids) {
            const lidUser = lidUserOf(lid);
            if (lidUser) {
                users.add(lidUser);
            }
        }
        if (!users.size) {
            return null;
        }
        const read = await this.read([...users].map(lidUser => `lid:${lidUser}`));
        const found = [];
        for (const lidUser of users) {
            const username = read(`lid:${lidUser}`);
            if (typeof username !== 'string') {
                continue;
            }
            this.mappingCache.set(`lid:${lidUser}`, username);
            this.mappingCache.set(`username:${username.toLowerCase()}`, lidUser);
            found.push({ lid: `${lidUser}@lid`, username });
        }
        return found.length ? found : null;
    }

    async getUsernameForLID(lid) {
        return (await this.getUsernamesForLIDs([lid]))?.[0]?.username || null;
    }

    /** the username was deleted: both directions go */
    async removeUsernameMappings(lids) {
        if (!Array.isArray(lids) || !lids.length) {
            return;
        }
        const users = [...new Set(lids.map(lidUserOf).filter(Boolean))];
        if (!users.length) {
            return;
        }
        const read = await this.read(users.map(lidUser => `lid:${lidUser}`));
        const updates = {};
        for (const lidUser of users) {
            const username = read(`lid:${lidUser}`);
            updates[`lid:${lidUser}`] = null;
            if (typeof username === 'string') {
                updates[`username:${username.toLowerCase()}`] = null;
            }
        }
        await this.keys.set({ [NAMESPACE]: updates });
        for (const key of Object.keys(updates)) {
            this.mappingCache.delete(key);
        }
    }

    close() {
        this.mappingCache.clear();
    }
}
