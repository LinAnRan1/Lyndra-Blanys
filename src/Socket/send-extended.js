/* Lyndrā-Blanys. Attribution and license terms: see LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom'
import { proto } from '../../WAProto/index.js'
import { AssociationType } from '../Types/Message.js'
import { generateMessageIDV2 } from '../Utils/generics.js'
import { generateWAMessage, generateWAMessageFromContent, normalizeMessageContent } from '../Utils/messages.js'
import { prepareAudioStickerMessage } from '../Utils/audio-sticker.js'
import { getChatThemeExamples, isChatThemeExample, prepareChatThemeMessages } from '../Utils/chat-theme.js'
import { senderKeyResetSummary } from '../Utils/sender-key-memory.js'
import { isJidGroup, isLidUser, isPnUser } from '../WABinary/index.js'

export const makeSendExtensions = ({ config, logger, authState, messageMutex, upsertMessage, relayMessage, waUploadToServer, updateMemberLabel, signalRepository }) => {
    const sendHD = async (jid, content, options = {}) => {
        const userJid = authState.creds.me.id;
        const isVideo = !!content.video;
        const media = isVideo ? content.video : content.image;
        if (!media) {
            throw new Boom('sendHD needs { image } or { video }', { statusCode: 400 });
        }
        const hdSource = (content.hd && content.hd !== true) ? content.hd : media;
        const parentContent = { ...content };
        delete parentContent.hd;
        const mediaKey = isVideo ? 'videoMessage' : 'imageMessage';
        const parentPaired = isVideo ? proto.ContextInfo.PairedMediaType.SD_VIDEO_PARENT : proto.ContextInfo.PairedMediaType.SD_IMAGE_PARENT;
        const childPaired = isVideo ? proto.ContextInfo.PairedMediaType.HD_VIDEO_CHILD : proto.ContextInfo.PairedMediaType.HD_IMAGE_CHILD;
        const association = isVideo ? AssociationType.HD_VIDEO_DUAL_UPLOAD : AssociationType.HD_IMAGE_DUAL_UPLOAD;
        const genOpts = {
            logger,
            userJid,
            upload: waUploadToServer,
            mediaCache: config.mediaCache,
            options: config.options,
            ...options
        };
        const relayOpts = {
            useCachedGroupMetadata: options.useCachedGroupMetadata,
            statusJidList: options.statusJidList,
            additionalAttributes: options.additionalAttributes,
            additionalNodes: options.additionalNodes
        };
        const emit = message => {
            if (config.emitOwnEvents) {
                process.nextTick(() => { messageMutex.mutex(() => upsertMessage(message, 'append')); });
            }
        };
        const parent = await generateWAMessage(jid, parentContent, { ...genOpts, messageId: generateMessageIDV2(userJid) });
        const parentInner = normalizeMessageContent(parent.message);
        parentInner[mediaKey].contextInfo = { ...(parentInner[mediaKey].contextInfo || {}), pairedMediaType: parentPaired };
        await relayMessage(jid, parent.message, { messageId: parent.key.id, ...relayOpts });
        emit(parent);
        const child = await generateWAMessage(jid, isVideo ? { video: hdSource } : { image: hdSource }, { ...genOpts, messageId: generateMessageIDV2(userJid) });
        const childInner = normalizeMessageContent(child.message);
        childInner[mediaKey].contextInfo = { ...(childInner[mediaKey].contextInfo || {}), pairedMediaType: childPaired };
        child.message.messageContextInfo = { ...(child.message.messageContextInfo || {}), messageAssociation: { parentMessageKey: parent.key, associationType: association } };
        await relayMessage(jid, child.message, { messageId: child.key.id, ...relayOpts });
        emit(child);
        return parent;
    };
    const sendImgVid = async (jid, content, options = {}) => {
        const userJid = authState.creds.me.id;
        const { image, video, caption } = content;
        if (!image || !video) {
            throw new Boom('sendImgVid needs { image, video }', { statusCode: 400 });
        }
        const genOpts = {
            logger,
            userJid,
            upload: waUploadToServer,
            mediaCache: config.mediaCache,
            options: config.options,
            ...options
        };
        const relayOpts = {
            useCachedGroupMetadata: options.useCachedGroupMetadata,
            statusJidList: options.statusJidList,
            additionalAttributes: options.additionalAttributes,
            additionalNodes: options.additionalNodes
        };
        const emit = message => {
            if (config.emitOwnEvents) {
                process.nextTick(() => { messageMutex.mutex(() => upsertMessage(message, 'append')); });
            }
        };
        const parent = await generateWAMessage(jid, { image, caption }, { ...genOpts, messageId: generateMessageIDV2(userJid) });
        await relayMessage(jid, parent.message, { messageId: parent.key.id, ...relayOpts });
        emit(parent);
        const child = await generateWAMessage(jid, { video }, { ...genOpts, messageId: generateMessageIDV2(userJid) });
        child.message.messageContextInfo = { ...(child.message.messageContextInfo || {}), messageAssociation: { associationType: AssociationType.MOTION_PHOTO, parentMessageKey: parent.key } };
        await relayMessage(jid, child.message, { messageId: child.key.id, ...relayOpts });
        emit(child);
        return parent;
    };
    const sendAudioSticker = async (jid, content, options = {}) => {
        const userJid = authState.creds.me.id;
        const genOpts = {
            logger,
            userJid,
            upload: waUploadToServer,
            mediaCache: config.mediaCache,
            options: config.options,
            ...options
        };
        const message = await prepareAudioStickerMessage(content || {}, genOpts);
        const full = generateWAMessageFromContent(jid, message, { ...genOpts, messageId: generateMessageIDV2(userJid) });
        await relayMessage(jid, full.message, {
            messageId: full.key.id,
            useCachedGroupMetadata: options.useCachedGroupMetadata,
            statusJidList: options.statusJidList,
            additionalAttributes: options.additionalAttributes,
            additionalNodes: options.additionalNodes
        });
        if (config.emitOwnEvents) {
            process.nextTick(() => { messageMutex.mutex(() => upsertMessage(full, 'append')); });
        }
        return full;
    };
    const setThemeGroup = async (jid, content, options = {}) => {
        if (isChatThemeExample(content)) {
            return getChatThemeExamples();
        }
        if (!isJidGroup(jid)) {
            throw new Boom('setThemeGroup only accepts a group jid', { statusCode: 400, data: { jid } });
        }
        const userJid = authState.creds.me.id;
        const genOpts = {
            logger,
            userJid,
            upload: waUploadToServer,
            mediaCache: config.mediaCache,
            options: config.options,
            ...options,
            jid
        };
        const messages = await prepareChatThemeMessages(content, genOpts);
        const sent = [];
        for (const message of messages) {
            const full = generateWAMessageFromContent(jid, message, { ...genOpts, messageId: generateMessageIDV2(userJid) });
            await relayMessage(jid, full.message, {
                messageId: full.key.id,
                mediaType: 'chat_theme',
                messageType: 'media',
                useCachedGroupMetadata: options.useCachedGroupMetadata,
                statusJidList: options.statusJidList,
                additionalAttributes: options.additionalAttributes,
                additionalNodes: options.additionalNodes
            });
            if (config.emitOwnEvents) {
                process.nextTick(() => { messageMutex.mutex(() => upsertMessage(full, 'append')); });
            }
            sent.push(full);
        }
        return sent.length === 1 ? sent[0] : sent;
    };
    const statusContent = (message, what) => {
        const content = typeof message === 'string' ? { extendedTextMessage: { text: message } } : message;
        if (!content || typeof content !== 'object') {
            throw new Boom(`${what} must be a string or a proto message`, { statusCode: 400 });
        }
        return content;
    };
    const needStatusList = (options, what) => {
        if (!Array.isArray(options.statusJidList) || options.statusJidList.length === 0) {
            throw new Boom(`${what} needs options.statusJidList`, { statusCode: 400 });
        }
        return options.statusJidList;
    };
    /** post a status to the people in options.statusJidList; `message` is a text or a proto message */
    const sendStatus = async (message, options = {}) => {
        const statusJidList = needStatusList(options, 'sendStatus');
        return relayMessage('status@broadcast', statusContent(message, 'status message'), {
            ...options,
            statusJidList,
            additionalNodes: options.additionalNodes || []
        });
    };
    /** like sendStatus, but only the devices passing the private relay filter can read it */
    const sendPrivateStatus = async (message, options = {}) => {
        const statusJidList = needStatusList(options, 'sendPrivateStatus');
        return sendPrivateRelay('status@broadcast', statusContent(message, 'private status message'), { ...options, statusJidList });
    };
    /** post a status inside a group */
    const sendGroupStatus = async (jid, message, options = {}) => {
        if (!isJidGroup(jid)) {
            throw new Boom('sendGroupStatus needs a group jid', { statusCode: 400 });
        }
        return relayMessage(jid, { groupStatusMessageV2: { message: statusContent(message, 'group status message') } }, {
            ...options,
            additionalNodes: [...(options.additionalNodes || []), { tag: 'meta', attrs: { is_group_status: 'true' } }]
        });
    };
    const resetGroupSenderKey = async (jid) => {
        if (!isJidGroup(jid)) {
            throw new Boom('resetGroupSenderKey needs a group jid', { statusCode: 400 })
        }
        const stored = await authState.keys.get('sender-key-memory', [jid])
        const summary = senderKeyResetSummary(stored, jid)
        await authState.keys.set({ 'sender-key-memory': { [jid]: null } })
        logger.info(summary, 'cleared sender key memory, the next send redistributes the key')
        return summary
    }
    const removeMemberLabel = (jid) => updateMemberLabel(jid, '')
    /** a phone number, PN JID or LID (with or without a device) -> a JID, or null when it is none of those */
    const toTargetJid = (value) => {
        const text = String(value ?? '').trim();
        if (!text) return null;
        if (text.includes('@')) return text.replace(/@c\.us$/, '@s.whatsapp.net');
        const digits = text.replace(/\D/g, '');
        return digits.length >= 5 ? `${digits}@s.whatsapp.net` : null;
    };
    /**
     * Send a proto message to a chosen set of devices only.
     *   mode 'include'  -> only `target` receives it; 'exclude' -> everyone except `target`
     *   deviceMode      -> 'all' | 'primary' (phones) | 'secondary' (linked devices)
     * In a group (or status) a fresh sender key is made for the send and handed only to the devices that
     * pass the filter, so the others cannot read it; hideDecryptFail (default true) keeps their chat clean.
     * Resolves with the message id.
     */
    const sendPrivateRelay = async (jid, message, options = {}) => {
        if (!message || typeof message !== 'object') {
            throw new Boom('sendPrivateRelay needs a proto message object', { statusCode: 400 });
        }
        const { mode = 'exclude', target = [], deviceMode = 'all', hideDecryptFail = true, messageId, ...relayOptions } = options;
        if (mode !== 'include' && mode !== 'exclude') {
            throw new Boom(`invalid private relay mode: ${String(mode)}`, { statusCode: 400 });
        }
        if (!['all', 'primary', 'secondary'].includes(deviceMode)) {
            throw new Boom(`invalid private relay deviceMode: ${String(deviceMode)}`, { statusCode: 400 });
        }
        const targets = new Set();
        for (const raw of Array.isArray(target) ? target : [target]) {
            const targetJid = toTargetJid(raw);
            if (!targetJid) {
                throw new Boom(`invalid private relay target: ${String(raw)}`, { statusCode: 400 });
            }
            targets.add(targetJid);
            // the same person can be addressed by phone number or by LID, so cover both
            try {
                const other = isPnUser(targetJid)
                    ? await signalRepository.lidMapping.getLIDForPN(targetJid)
                    : isLidUser(targetJid)
                        ? await signalRepository.lidMapping.getPNForLID(targetJid)
                        : null;
                if (other) targets.add(other);
            } catch (err) {
                logger.debug({ err, target: targetJid }, 'private relay could not map the target between PN and LID');
            }
        }
        if (mode === 'include' && targets.size === 0) {
            throw new Boom('private relay in include mode needs at least one target', { statusCode: 400 });
        }
        const id = messageId || generateMessageIDV2(authState.creds.me.id);
        await relayMessage(jid, message, {
            ...relayOptions,
            messageId: id,
            deviceFilter: { mode, target: [...targets], deviceMode },
            hideDecryptFail,
            rotateSenderKey: isJidGroup(jid) || jid === 'status@broadcast'
        });
        return id;
    };
    return { sendHD, sendImgVid, sendAudioSticker, sendStAudioMessage: sendAudioSticker, setThemeGroup, setThemGroup: setThemeGroup, setTgemGroup: setThemeGroup, resetGroupSenderKey, removeMemberLabel, sendPrivateRelay, sendStatus, sendPrivateStatus, sendGroupStatus }
}
