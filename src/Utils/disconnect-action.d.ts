export interface DisconnectAction {
	code?: number
	message?: string
	/** reconnect with a new socket */
	reconnect: boolean
	/** the saved login is invalid: delete the session folder and pair again */
	clearSession: boolean
	/** wait this long before reconnecting */
	delayMs: number
	reason: string
}
export interface DisconnectActionOptions {
	/** how many reconnects in a row already failed (resets to 0 after `connection: 'open'`) */
	attempt?: number
	baseDelayMs?: number
	maxDelayMs?: number
	maxAttempts?: number
}
export declare const getDisconnectAction: (
	lastDisconnect: { error?: Error | undefined; date?: Date } | undefined,
	options?: DisconnectActionOptions
) => DisconnectAction
