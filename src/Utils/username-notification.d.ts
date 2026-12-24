export interface UsernameNotification {
    operation: 'UsernameSetNotification' | 'UsernameDeleteNotification' | 'UsernameUpdateNotification' | 'AccountSyncUsernameNotification'
    id: string | null
    username: string | null
    displayName: string | null
    state: string | null
    pin: string | null
    context: string | null
    hash: string | null
    /** the notification is about our own account */
    self: boolean
    /** the payload carried username info (a null username then means "no username") */
    hasInfo: boolean
}
export declare const normalizeUsernameJid: (jid: unknown) => string | null
export declare const parseUsernameNotification: (operation: string, data: unknown) => UsernameNotification | null
