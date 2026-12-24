import NodeCache from '@cacheable/node-cache';
import { Boom } from '@hapi/boom';
import Long from 'long';
import { proto } from '../../WAProto/index.js';
import type { MessageReceiptType, MessageRelayOptions, NewChatMessageCapInfo, SocketConfig, WAMessage, WAMessageKey } from '../Types/index.js';
import { RetryReason } from '../Utils/message-retry-manager.js';
import { type BinaryNode, type JidWithDevice } from '../WABinary/index.js';
export declare const makeMessagesRecvSocket: (config: SocketConfig) => {
    sendMessageAck: (node: BinaryNode, errorCode?: number) => Promise<void>;
    sendRetryRequest: (node: BinaryNode, forceIncludeKeys?: boolean, errorCode?: RetryReason) => Promise<void>;
    rejectCall: (callId: string, callFrom: string) => Promise<void>;
    fetchMessageHistory: (count: number, oldestMsgKey: WAMessageKey, oldestMsgTimestamp: number | Long) => Promise<string>;
    requestPlaceholderResend: (messageKey: WAMessageKey, msgData?: Partial<WAMessage>) => Promise<string | undefined>;
    messageRetryManager: import("../Utils/index.js").MessageRetryManager | null;
    outboundResendCache: import("../Types/index.js").CacheStore | NodeCache<{
        jid: string;
        message: proto.IMessage;
    }>;
    updateMediaMessage: (message: WAMessage) => Promise<WAMessage>;
    sendMessage: (jid: string, content: import("../Types/index.js").AnyMessageContent, options?: import("../Types/index.js").MiscMessageGenerationOptions) => Promise<any>;
    sendStatusMention: (content: import("../Types/index.js").AnyMessageContent, jids?: string[]) => Promise<WAMessage>;
    getPrivacyTokens: (jids: string[]) => Promise<any>;
    swgc: (jid: string, content: import("../Types/index.js").AnyMessageContent, _options?: import("../Types/index.js").MiscMessageGenerationOptions) => Promise<any>;
    sendPreview: (jid: string, preview: {
        text?: string;
        caption?: string;
        url?: string;
        matchedText?: string;
        title?: string;
        description?: string;
        previewType?: number;
        inviteLinkGroupTypeV2?: number;
        image?: Buffer | string;
        jpegThumbnail?: Buffer | Uint8Array;
        thumbnailWidth?: number;
        thumbnailHeight?: number;
    }, options?: import("../Types/index.js").MiscMessageGenerationOptions) => Promise<string>;
    sendTable: (jid: string, title: string, headers: string[], rows: string[][], quoted?: import("../Utils/index.js").QuotedMessage | null, options?: import("../Utils/index.js").RichMessageOptions) => Promise<{
        message: proto.IMessage;
        messageId: string;
    }>;
    sendTableV2: (jid: string, table: string[], quoted?: import("../Utils/index.js").QuotedMessage | null, options?: import("../Utils/index.js").TableV2Options) => Promise<{
        message: proto.IMessage;
        messageId: string;
    }>;
    sendList: (jid: string, title: string, items: (string | string[])[], quoted?: import("../Utils/index.js").QuotedMessage | null, options?: import("../Utils/index.js").RichMessageOptions) => Promise<{
        message: proto.IMessage;
        messageId: string;
    }>;
    sendCodeBlock: (jid: string, code: string, quoted?: import("../Utils/index.js").QuotedMessage | null, options?: import("../Utils/index.js").CodeBlockOptions) => Promise<{
        message: proto.IMessage;
        messageId: string;
    }>;
    sendCodeBlockV2: (jid: string, code: string, quoted?: import("../Utils/index.js").QuotedMessage | null, options?: import("../Utils/index.js").CodeBlockV2Options) => Promise<{
        message: proto.IMessage;
        messageId: string;
    }>;
    sendLink: (jid: string, text: string, links: Parameters<typeof import("../Utils/index.js").generateLinkContent>[1], quoted?: import("../Utils/index.js").QuotedMessage | null, options?: import("../Utils/index.js").LinkMessageOptions) => Promise<{
        message: proto.IMessage;
        messageId: string;
    }>;
    sendLinkV2: (jid: string, text: string, links: Parameters<typeof import("../Utils/index.js").generateLinkContentV2>[1], quoted?: import("../Utils/index.js").QuotedMessage | null, options?: import("../Utils/index.js").LinkV2MessageOptions) => Promise<{
        message: proto.IMessage;
        messageId: string;
    }>;
    sendLatex: (jid: string, quoted: import("../Utils/index.js").QuotedMessage | null | undefined, options: import("../Utils/index.js").LatexOptions) => Promise<{
        message: proto.IMessage;
        messageId: string;
    }>;
    sendLatexImage: (jid: string, quoted: import("../Utils/index.js").QuotedMessage | null | undefined, options: import("../Utils/index.js").LatexImageOptions, renderLatexToPng: import("../Utils/index.js").LatexRenderFn, uploadFn: import("../Utils/index.js").MediaUploadFn) => Promise<{
        message: proto.IMessage;
        messageId: string;
    }>;
    sendLatexInlineImage: (jid: string, quoted: import("../Utils/index.js").QuotedMessage | null | undefined, options: import("../Utils/index.js").LatexImageOptions, renderLatexToPng: import("../Utils/index.js").LatexRenderFn, uploadFn: import("../Utils/index.js").MediaUploadFn) => Promise<{
        message: proto.IMessage;
        messageId: string;
    }>;
    captureUnifiedResponse: (msg: proto.IMessage) => import("../Utils/index.js").CapturedUnifiedResponse | null;
    sendUnifiedResponse: (jid: string, quoted: import("../Utils/index.js").QuotedMessage | null | undefined, captured: import("../Utils/index.js").CapturedUnifiedResponse) => Promise<{
        message: proto.IMessage;
        messageId: string;
    }>;
    sendRichMessage: (jid: string, submessages: any[], quoted?: import("../Utils/index.js").QuotedMessage | null, _options?: object) => Promise<{
        message: proto.IMessage;
        messageId: string;
    }>;
    sendHD: (jid: any, content: any, options?: {}) => Promise<WAMessage>;
    sendImgVid: (jid: any, content: any, options?: {}) => Promise<WAMessage>;
    sendAudioSticker: (jid: any, content: any, options?: {}) => Promise<WAMessage>;
    sendStAudioMessage: (jid: any, content: any, options?: {}) => Promise<WAMessage>;
    setThemeGroup: (jid: any, content: any, options?: {}) => Promise<WAMessage | WAMessage[] | {
        themes: Readonly<Record<string, string>>;
        bubbles: Readonly<Record<string, string>>;
        animatedWallpapers: Readonly<Record<string, string>>;
        usage: string[];
    } | undefined>;
    setThemGroup: (jid: any, content: any, options?: {}) => Promise<WAMessage | WAMessage[] | {
        themes: Readonly<Record<string, string>>;
        bubbles: Readonly<Record<string, string>>;
        animatedWallpapers: Readonly<Record<string, string>>;
        usage: string[];
    } | undefined>;
    setTgemGroup: (jid: any, content: any, options?: {}) => Promise<WAMessage | WAMessage[] | {
        themes: Readonly<Record<string, string>>;
        bubbles: Readonly<Record<string, string>>;
        animatedWallpapers: Readonly<Record<string, string>>;
        usage: string[];
    } | undefined>;
    resetGroupSenderKey: (jid: any) => Promise<{
        jid: string;
        cleared: number;
        devices: string[];
    }>;
    removeMemberLabel: (jid: any) => any;
    sendPrivateRelay: (jid: any, message: any, options?: {}) => Promise<any>;
    sendStatus: (message: any, options?: {}) => Promise<any>;
    sendPrivateStatus: (message: any, options?: {}) => Promise<any>;
    sendGroupStatus: (jid: any, message: any, options?: {}) => Promise<any>;
    userDevicesCache: import("../Types/index.js").PossiblyExtendedCacheStore | NodeCache<JidWithDevice[]>;
    devicesMutex: {
        mutex<T>(code: () => Promise<T> | T): Promise<T>;
    };
    issuePrivacyTokens: (jids: string[], timestamp?: number) => Promise<any>;
    assertSessions: (jids: string[], force?: boolean) => Promise<boolean>;
    relayMessage: (jid: string, message: proto.IMessage, { messageId: msgId, participant, additionalAttributes, additionalNodes, useUserDevicesCache, useCachedGroupMetadata, statusJidList, noSelfSync, deviceFilter, hideDecryptFail, rotateSenderKey, mediaType: forcedMediaType, messageType: forcedMessageType }: MessageRelayOptions) => Promise<string>;
    sendReceipt: (jid: string, participant: string | undefined, messageIds: string[], type: MessageReceiptType) => Promise<void>;
    sendReceipts: (keys: WAMessageKey[], type: MessageReceiptType) => Promise<void>;
    readMessages: (keys: WAMessageKey[]) => Promise<void>;
    refreshMediaConn: (forceGet?: boolean) => Promise<import("../Types/index.js").MediaConnInfo>;
    getMediaHost: () => string;
    waUploadToServer: import("../Types/index.js").WAMediaUploadFunction;
    richApi: import("./dugong.js").Dugong;
    fetchPrivacySettings: (force?: boolean) => Promise<{
        [_: string]: string;
    }>;
    sendPeerDataOperationMessage: (pdoMessage: proto.Message.IPeerDataOperationRequestMessage) => Promise<string>;
    createParticipantNodes: (recipientJids: string[], message: proto.IMessage, extraAttrs?: BinaryNode["attrs"], dsmMessage?: proto.IMessage) => Promise<{
        nodes: BinaryNode[];
        shouldIncludeDeviceIdentity: boolean;
    }>;
    getUSyncDevices: (jids: string[], useCache: boolean, ignoreZeroDevices: boolean) => Promise<(JidWithDevice & {
        jid: string;
    })[]>;
    updateMemberLabel: (jid: string, memberLabel: string, options?: {
        additionalNodes?: BinaryNode[];
    }) => Promise<{
        jid: string;
        label: string;
        messageId: string;
    }>;
    executeWMexQuery: <T>(variables: Record<string, unknown>, queryId: string, dataPath: string) => Promise<T>;
    newsletterFetchAllSubscribe: () => Promise<unknown>;
    newsletterAction: (jid: string, type: string) => Promise<void>;
    newsletterMultipleFollow: (jids: string) => Promise<void>;
    cekIDSaluran: (url: string) => Promise<{
        id: string | undefined;
        state: string | undefined;
        creation_time: number;
        name: string | undefined;
        description: string | undefined;
        invite: string | undefined;
        picture: string;
        preview: string;
        subscribers: number;
        verification: string | undefined;
        viewer_metadata: unknown;
        protobuf?: {} | undefined;
    }>;
    newsletterCreate: (name: string, description?: string) => Promise<import("../Types/index.js").NewsletterMetadata>;
    newsletterUpdate: (jid: string, updates: import("../Types/index.js").NewsletterUpdate) => Promise<unknown>;
    newsletterSubscribers: (jid: string, options?: {
        count?: number;
    }) => Promise<any>;
    newsletterMetadata: (type: "invite" | "jid", key: string, options?: Record<string, unknown>) => Promise<import("../Types/index.js").NewsletterMetadata | null>;
    newsletterFollow: (jid: string) => Promise<unknown>;
    newsletterUnfollow: (jid: string) => Promise<unknown>;
    newsletterMute: (jid: string) => any;
    newsletterUnmute: (jid: string) => any;
    newsletterUpdateName: (jid: string, name: string) => Promise<unknown>;
    newsletterUpdateDescription: (jid: string, description: string) => Promise<unknown>;
    newsletterUpdatePicture: (jid: string, content: import("../Types/index.js").WAMediaUpload) => Promise<unknown>;
    newsletterRemovePicture: (jid: string) => Promise<unknown>;
    newsletterReactMessage: (jid: string, serverId: string, reaction?: string) => Promise<void>;
    newsletterFetchMessages: (jid: string, count: number, since: number, after: number) => Promise<any>;
    subscribeNewsletterUpdates: (jid: string) => Promise<{
        duration: string;
    } | null>;
    newsletterAdminCount: (jid: string) => Promise<number>;
    newsletterChangeOwner: (jid: string, newOwnerJid: string) => Promise<void>;
    newsletterDemote: (jid: string, userJid: string) => Promise<void>;
    newsletterDelete: (jid: string) => Promise<void>;
    groupQuery: (jid: string, type: "get" | "set", content: BinaryNode[]) => Promise<any>;
    groupMetadata: (jid: string) => Promise<import("../Types/index.js").GroupMetadata>;
    groupCreate: (subject: string, participants: string[]) => Promise<import("../Types/index.js").GroupMetadata>;
    groupLeave: (id: string) => Promise<void>;
    groupUpdateSubject: (jid: string, subject: string) => Promise<void>;
    groupRequestParticipantsList: (jid: string) => Promise<{
        [key: string]: string;
    }[]>;
    groupRequestParticipantsUpdate: (jid: string, participants: string[], action: "approve" | "reject") => Promise<{
        status: string;
        jid: string | undefined;
    }[]>;
    groupParticipantsUpdate: (jid: string, participants: string[], action: import("../Types/index.js").ParticipantAction) => Promise<{
        status: string;
        jid: string | undefined;
        content: BinaryNode;
    }[]>;
    groupUpdateDescription: (jid: string, description?: string) => Promise<void>;
    groupInviteCode: (jid: string) => Promise<string | undefined>;
    groupRevokeInvite: (jid: string) => Promise<string | undefined>;
    groupAcceptInvite: (code: string) => Promise<string | undefined>;
    groupRevokeInviteV4: (groupJid: string, invitedJid: string) => Promise<boolean>;
    groupAcceptInviteV4: (key: string | WAMessageKey, inviteMessage: proto.Message.IGroupInviteMessage) => Promise<any>;
    groupGetInviteInfo: (code: string) => Promise<import("../Types/index.js").GroupMetadata>;
    groupToggleEphemeral: (jid: string, ephemeralExpiration: number) => Promise<void>;
    groupSettingUpdate: (jid: string, setting: "announcement" | "not_announcement" | "locked" | "unlocked") => Promise<void>;
    groupMemberAddMode: (jid: string, mode: "admin_add" | "all_member_add") => Promise<void>;
    groupJoinApprovalMode: (jid: string, mode: "on" | "off") => Promise<void>;
    groupFetchAllParticipating: () => Promise<{
        [_: string]: import("../Types/index.js").GroupMetadata;
    }>;
    serverProps: {
        privacyTokenOn1to1: boolean;
        profilePicPrivacyToken: boolean;
        lidTrustedTokenIssueToLid: boolean;
    };
    fetchProps: ({ full }?: {
        full?: boolean;
    }) => Promise<{
        [_: string]: string;
    }>;
    getServerProps: ({ refresh }?: {
        refresh?: boolean;
    }) => Promise<{
        [_: string]: string;
    }>;
    createCallLink: (type: "audio" | "video", event?: {
        startTime: number;
    }, timeoutMs?: number) => Promise<string | undefined>;
    getBotListV2: () => Promise<import("../Types/index.js").BotListInfo[]>;
    messageMutex: {
        mutex<T>(code: () => Promise<T> | T): Promise<T>;
    };
    receiptMutex: {
        mutex<T>(code: () => Promise<T> | T): Promise<T>;
    };
    appStatePatchMutex: {
        mutex<T>(code: () => Promise<T> | T): Promise<T>;
    };
    notificationMutex: {
        mutex<T>(code: () => Promise<T> | T): Promise<T>;
    };
    upsertMessage: (msg: WAMessage, type: import("../Types/index.js").MessageUpsertType) => Promise<void>;
    appPatch: (patchCreate: import("../Types/index.js").WAPatchCreate) => Promise<void>;
    sendPresenceUpdate: (type: import("../Types/index.js").WAPresence, toJid?: string) => Promise<void>;
    presenceSubscribe: (toJid: string) => Promise<void>;
    profilePictureUrl: (jid: string, type?: "preview" | "image", timeoutMs?: number) => Promise<string | undefined>;
    fetchBlocklist: () => Promise<(string | undefined)[]>;
    fetchStatus: (...jids: string[]) => Promise<import("../index.js").USyncQueryResultList[] | undefined>;
    fetchDisappearingDuration: (...jids: string[]) => Promise<import("../index.js").USyncQueryResultList[] | undefined>;
    updateProfilePicture: (jid: string, content: import("../Types/index.js").WAMediaUpload, dimensions?: {
        width: number;
        height: number;
    }) => Promise<void>;
    removeProfilePicture: (jid: string) => Promise<void>;
    updateProfileStatus: (status: string) => Promise<void>;
    updateProfileName: (name: string) => Promise<void>;
    updateBlockStatus: (jid: string, action: "block" | "unblock") => Promise<void>;
    blockContact: (jid: string) => Promise<void>;
    unblockContact: (jid: string) => Promise<void>;
    updateDisableLinkPreviewsPrivacy: (isPreviewsDisabled: boolean) => Promise<void>;
    updateCallPrivacy: (value: import("../Types/index.js").WAPrivacyCallValue) => Promise<void>;
    updateMessagesPrivacy: (value: import("../Types/index.js").WAPrivacyMessagesValue) => Promise<void>;
    updateLastSeenPrivacy: (value: import("../Types/index.js").WAPrivacyValue) => Promise<void>;
    updateOnlinePrivacy: (value: import("../Types/index.js").WAPrivacyOnlineValue) => Promise<void>;
    updateProfilePicturePrivacy: (value: import("../Types/index.js").WAPrivacyValue) => Promise<void>;
    updateStatusPrivacy: (value: import("../Types/index.js").WAPrivacyValue) => Promise<void>;
    updateReadReceiptsPrivacy: (value: import("../Types/index.js").WAReadReceiptsValue) => Promise<void>;
    updateGroupsAddPrivacy: (value: import("../Types/index.js").WAPrivacyGroupAddValue) => Promise<void>;
    updateDefaultDisappearingMode: (duration: number) => Promise<void>;
    getBusinessProfile: (jid: string) => Promise<import("../Types/index.js").WABusinessProfile | void>;
    resyncAppState: (collections: readonly ("critical_unblock_low" | "regular_high" | "regular_low" | "critical_block" | "regular")[], isInitialSync: boolean) => Promise<void>;
    chatModify: (mod: import("../Types/index.js").ChatModification, jid: string) => Promise<void>;
    cleanDirtyBits: (type: "account_sync" | "groups", fromTimestamp?: number | string) => Promise<void>;
    addOrEditContact: (jid: string, contact: proto.SyncActionValue.IContactAction) => Promise<void>;
    removeContact: (jid: string) => Promise<void>;
    placeholderResendCache: import("../Types/index.js").CacheStore;
    addLabel: (jid: string, labels: import("../Types/Label.js").LabelActionBody) => Promise<void>;
    addChatLabel: (jid: string, labelId: string) => Promise<void>;
    removeChatLabel: (jid: string, labelId: string) => Promise<void>;
    addMessageLabel: (jid: string, messageId: string, labelId: string) => Promise<void>;
    removeMessageLabel: (jid: string, messageId: string, labelId: string) => Promise<void>;
    star: (jid: string, messages: {
        id: string;
        fromMe?: boolean;
    }[], star: boolean) => Promise<void>;
    addOrEditQuickReply: (quickReply: import("../Types/Bussines.js").QuickReplyAction) => Promise<void>;
    removeQuickReply: (timestamp: string) => Promise<void>;
    type: "md";
    ws: import("./Client/websocket.js").WebSocketClient;
    ev: import("../Types/index.js").BaileysEventEmitter & {
        process(handler: (events: Partial<import("../Types/index.js").BaileysEventMap>) => void | Promise<void>): () => void;
        buffer(): void;
        createBufferedFunction<A extends any[], T>(work: (...args: A) => Promise<T>): (...args: A) => Promise<T>;
        flush(): boolean;
        isBuffering(): boolean;
        destroy(): void;
    };
    authState: {
        creds: import("../Types/index.js").AuthenticationCreds;
        keys: import("../Types/index.js").SignalKeyStoreWithTransaction;
    };
    signalRepository: import("../Types/index.js").SignalRepositoryWithLIDStore;
    user: import("../Types/index.js").Contact | undefined;
    generateMessageTag: () => string;
    query: (node: BinaryNode, timeoutMs?: number) => Promise<any>;
    waitForMessage: <T>(msgId: string, timeoutMs?: number | undefined) => Promise<T | undefined>;
    waitForSocketOpen: () => Promise<void>;
    sendRawMessage: (data: Uint8Array | Buffer) => Promise<void>;
    sendNode: (frame: BinaryNode) => Promise<void>;
    logout: (msg?: string) => Promise<void>;
    end: (error: Error | undefined) => Promise<void>;
    registerSocketEndHandler: (handler: (error: Error | undefined) => void | Promise<void>) => void;
    onUnexpectedError: (err: Error | Boom, msg: string) => void;
    uploadPreKeys: (count?: number) => Promise<void>;
    uploadPreKeysToServerIfRequired: () => Promise<void>;
    digestKeyBundle: () => Promise<void>;
    rotateSignedPreKey: () => Promise<void>;
    requestPairingCode: (phoneNumber: string, customPairingCode?: string) => Promise<string>;
    cancelPairingCode: () => boolean;
    updateServerTimeOffset: ({ attrs }: BinaryNode) => void;
    sendUnifiedSession: () => Promise<void>;
    wamBuffer: import("../index.js").BinaryInfo;
    waitForConnectionUpdate: (check: (u: Partial<import("../Types/index.js").ConnectionState>) => Promise<boolean | undefined>, timeoutMs?: number) => Promise<void>;
    sendWAMBuffer: (wamBuffer: Buffer) => Promise<any>;
    executeUSyncQuery: (usyncQuery: import("../index.js").USyncQuery) => Promise<import("../index.js").USyncQueryResult | undefined>;
    onWhatsApp: (...phoneNumber: string[]) => Promise<{
        jid: string;
        exists: boolean;
    }[] | undefined>;
    onWhatsAppUsername: (...usernames: Array<string | {
        username: string;
        pin?: string;
        usernameKey?: string;
    }>) => Promise<{
        jid: string;
        exists: boolean;
    }[]>;
    getUsernames: (...jids: Array<string | string[]>) => Promise<{
        jid: string;
        username: string;
    }[]>;
    getLIDForUsername: (username: string) => Promise<string | null>;
    getUsernameForLID: (lid: string) => Promise<string | null>;
    fetchAccountReachoutTimelock: () => Promise<import("../Types/index.js").ReachoutTimelockState>;
    fetchNewChatMessageCap: () => Promise<NewChatMessageCapInfo>;
};
//# sourceMappingURL=messages-recv.d.ts.map