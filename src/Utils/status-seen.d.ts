export type StatusKeyLike = { id?: string | null; participant?: string | null; participantAlt?: string | null; fromMe?: boolean | null; remoteJid?: string | null }
export type StatusRef = StatusKeyLike | { key: StatusKeyLike }
export type StatusReactRoute = { route: 'dm-lid' | 'dm-pn' | 'broadcast-lid' | 'broadcast-pn'; to: string; id?: string; ok: boolean; error?: string | number; timeout?: boolean }
export type StatusReactResult = { ok: boolean; accepted: number; emoji: string; key: StatusKeyLike; routes: StatusReactRoute[] }
export type AutoStatusOptions = {
	/** mark statuses as seen (default true) */
	view?: boolean
	/** react to statuses (default false) */
	react?: boolean
	emojis?: string[]
	delayRangeMs?: [number, number]
	concurrency?: number
	maxQueue?: number
	maxAgeSec?: number
	dedupMax?: number
	ackTimeoutMs?: number
	onSeen?: (message: any) => void
	onReact?: (message: any, result: StatusReactResult) => void
	onError?: (error: unknown, message: any) => void
}
export type AutoStatusHandler = { stop(): void; readonly seenCount: number; readonly reactCount: number; readonly queueSize: number; readonly config: Required<Pick<AutoStatusOptions, 'view' | 'react' | 'emojis' | 'delayRangeMs' | 'concurrency' | 'maxQueue' | 'maxAgeSec' | 'dedupMax' | 'ackTimeoutMs'>> }
export declare const isStatusMessage: (msg: any, options?: { maxAgeSec?: number }) => boolean
export declare const resolveStatusParticipant: (sock: any, key: StatusKeyLike) => Promise<{ mine: string | null; myLid: string | null; owner: string; ownerPn: string | null; ownerLid: string | null }>
export declare const markStatusSeen: (sock: any, keyOrKeys: StatusRef | StatusRef[]) => Promise<{ seen: number; keys: StatusKeyLike[] }>
export declare const reactToStatus: (
	sock: any,
	keyOrMsg: StatusRef,
	emoji?: string | string[],
	options?: { markSeen?: boolean; ackTimeoutMs?: number; throwOnFail?: boolean }
) => Promise<StatusReactResult>
export declare const createAutoStatusHandler: (sock: { ev: any }, options?: AutoStatusOptions) => AutoStatusHandler
export type StatusSocketMethods = {
	isStatusMessage: typeof isStatusMessage
	markStatusSeen: (keyOrKeys: StatusRef | StatusRef[]) => Promise<{ seen: number; keys: StatusKeyLike[] }>
	readStatus: (keyOrKeys: StatusRef | StatusRef[]) => Promise<{ seen: number; keys: StatusKeyLike[] }>
	statusReact: (keyOrMsg: StatusRef, emoji?: string | string[], options?: { markSeen?: boolean; ackTimeoutMs?: number; throwOnFail?: boolean }) => Promise<StatusReactResult>
	reactStatus: StatusSocketMethods['statusReact']
	enableAutoStatus: (options?: AutoStatusOptions) => AutoStatusHandler
	autoStatusHandler?: AutoStatusHandler
}
export declare const bindStatus: <T extends { ev: any }>(sock: T, config?: { autoStatus?: boolean | AutoStatusOptions }) => T & StatusSocketMethods
