export type GroupStatusContent = {
	text?: string
	image?: Buffer | { url: string }
	video?: Buffer | { url: string }
	audio?: Buffer | { url: string }
	caption?: string
	/** a message (yours or one that replies to media): its media, or the media it replies to, becomes the status */
	from?: any
	[key: string]: any
}
export type GroupStatusOptions = {
	delayMs?: number
	style?: { backgroundColor?: string | number; textColor?: string | number; font?: number; [key: string]: any }
	exclude?: string[]
	onProgress?: (info: { jid: string; ok: boolean; index: number; total: number; error?: string }) => void
	download?: (message: { key: any; message: any }) => Promise<Buffer>
}
export type GroupStatusResult = { total: number; sent: number; failed: number; results: { jid: string; ok: boolean; error?: string }[] }
export declare const findStatusSource: (ref: any) => { key: any; message: any } | null
export declare const resolveStatusContent: (sock: any, content: GroupStatusContent | string, options?: Pick<GroupStatusOptions, 'download'>) => Promise<Record<string, any>>
export declare const upswgc: (sock: any, target: string | string[] | 'all', content: GroupStatusContent | string, options?: GroupStatusOptions) => Promise<GroupStatusResult>
export type GroupStatusSocketMethods = {
	upswgc: (target: string | string[] | 'all', content: GroupStatusContent | string, options?: GroupStatusOptions) => Promise<GroupStatusResult>
}
export declare const bindGroupStatus: <T>(sock: T) => T & GroupStatusSocketMethods
