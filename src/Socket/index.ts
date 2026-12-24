import { createAntiBugGuard } from '../AnchorGuard/index.js'
import { createBugLogs } from '../BugLogs/index.js'
import { DEFAULT_CONNECTION_CONFIG } from '../Defaults'
import type { UserFacingSocketConfig } from '../Types'
import { prepareModernMessageContent } from '../Utils/modern-messages.js'
import {
	makeNewsletterStatusFetcher,
	makeNewsletterStatusReactionSender,
	makeNewsletterStatusRevokeSender,
	makeNewsletterStatusSender,
	makeNewsletterStatusUpdatesFetcher
} from '../Utils/newsletter-status.js'
import { bindViewOnce, type ViewOnceSocketMethods } from '../Utils/view-once-socket.js'
import { bindStatus, type StatusSocketMethods } from '../Utils/status-seen.js'
import { bindGroupStatus, type GroupStatusSocketMethods } from '../Utils/group-status-socket.js'
import { bindVoiceRecognition } from '../Utils/voice-recognition.js'
import { makeCommunitiesSocket } from './communities'

// export the last socket layer
const makeWASocket = (config: UserFacingSocketConfig) => {
	const newConfig = {
		...DEFAULT_CONNECTION_CONFIG,
		...config
	}

	const sock = makeCommunitiesSocket(newConfig)
	bindVoiceRecognition(sock as any, newConfig as any)
	bindViewOnce(sock as any, newConfig as any)
	bindStatus(sock as any, newConfig as any)
	bindGroupStatus(sock as any)

	// modern content shorthands (html apps, status extras, ...) are resolved before sending
	const sendMessage = sock.sendMessage.bind(sock)
	sock.sendMessage = ((jid: any, content: any, options: any = {}) =>
		sendMessage(jid, prepareModernMessageContent(content) as any, options)) as typeof sock.sendMessage

	const extended = Object.assign(sock, {
		sendNewsletterStatus: makeNewsletterStatusSender(sock as any, newConfig as any),
		sendNewsletterStatusReaction: makeNewsletterStatusReactionSender(sock as any),
		revokeNewsletterStatus: makeNewsletterStatusRevokeSender(sock as any),
		getNewsletterStatuses: makeNewsletterStatusFetcher(sock as any),
		getNewsletterStatusUpdates: makeNewsletterStatusUpdatesFetcher(sock as any)
	})

	// opt-in error printer, wrapped first so the guard sits on top of it; `bugLogs: true` or an options object. Sets `sock.bugLogs`
	const bugLogs = newConfig.bugLogs
		? createBugLogs(extended, newConfig.bugLogs === true ? {} : newConfig.bugLogs)
		: undefined

	// opt-in anti force-close guard; off unless `AnchorGuard: true`
	const anchorGuard = newConfig.AnchorGuard
		? createAntiBugGuard(extended, { logger: extended.logger, ...(newConfig.AnchorGuardConfig ?? {}) })
		: undefined

	// the view-once members exist only when `viewOnceCache` is on
	return Object.assign(extended, { anchorGuard, bugLogs }) as typeof extended & Partial<ViewOnceSocketMethods> & StatusSocketMethods & GroupStatusSocketMethods & { anchorGuard: typeof anchorGuard; bugLogs: typeof bugLogs }
}

export default makeWASocket
