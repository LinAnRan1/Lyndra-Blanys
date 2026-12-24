import { createAntiBugGuard } from '../AnchorGuard/index.js';
import { createBugLogs } from '../BugLogs/index.js';
import { DEFAULT_CONNECTION_CONFIG } from '../Defaults/index.js';
import { prepareModernMessageContent } from '../Utils/modern-messages.js';
import { makeNewsletterStatusFetcher, makeNewsletterStatusReactionSender, makeNewsletterStatusRevokeSender, makeNewsletterStatusSender, makeNewsletterStatusUpdatesFetcher } from '../Utils/newsletter-status.js';
import { bindViewOnce } from '../Utils/view-once-socket.js';
import { bindStatus } from '../Utils/status-seen.js';
import { bindGroupStatus } from '../Utils/group-status-socket.js';
import { bindVoiceRecognition } from '../Utils/voice-recognition.js';
import { makeCommunitiesSocket } from './communities.js';
// export the last socket layer
const makeWASocket = (config) => {
    const newConfig = {
        ...DEFAULT_CONNECTION_CONFIG,
        ...config
    };
    const sock = makeCommunitiesSocket(newConfig);
    bindVoiceRecognition(sock, newConfig);
    bindViewOnce(sock, newConfig);
    bindStatus(sock, newConfig);
    bindGroupStatus(sock);
    // modern content shorthands (html apps, status extras, ...) are resolved before sending
    const sendMessage = sock.sendMessage.bind(sock);
    sock.sendMessage = ((jid, content, options = {}) => sendMessage(jid, prepareModernMessageContent(content), options));
    const extended = Object.assign(sock, {
        sendNewsletterStatus: makeNewsletterStatusSender(sock, newConfig),
        sendNewsletterStatusReaction: makeNewsletterStatusReactionSender(sock),
        revokeNewsletterStatus: makeNewsletterStatusRevokeSender(sock),
        getNewsletterStatuses: makeNewsletterStatusFetcher(sock),
        getNewsletterStatusUpdates: makeNewsletterStatusUpdatesFetcher(sock)
    });
    // opt-in error printer, wrapped first so the guard sits on top of it; `bugLogs: true` or an options object. Sets `sock.bugLogs`
    const bugLogs = newConfig.bugLogs
        ? createBugLogs(extended, newConfig.bugLogs === true ? {} : newConfig.bugLogs)
        : undefined;
    // opt-in anti force-close guard; off unless `AnchorGuard: true`
    const anchorGuard = newConfig.AnchorGuard
        ? createAntiBugGuard(extended, { logger: extended.logger, ...(newConfig.AnchorGuardConfig ?? {}) })
        : undefined;
    // the view-once members exist only when `viewOnceCache` is on
    return Object.assign(extended, { anchorGuard, bugLogs });
};
export default makeWASocket;
//# sourceMappingURL=index.js.map