export type UsernameMappingPair = { lid: string; username: string }
export declare class UsernameMappingStore {
    constructor(keys: any, logger?: any);
    storeUsernameMappings(pairs: UsernameMappingPair[]): Promise<void>;
    getLIDsForUsernames(usernames: string[]): Promise<UsernameMappingPair[] | null>;
    getLIDForUsername(username: string): Promise<string | null>;
    getUsernamesForLIDs(lids: string[]): Promise<UsernameMappingPair[] | null>;
    getUsernameForLID(lid: string): Promise<string | null>;
    removeUsernameMappings(lids: string[]): Promise<void>;
    close(): void;
}
