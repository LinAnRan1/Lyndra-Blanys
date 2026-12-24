import { QueryIds, XWAPaths } from '../Types/index.js';
import { generateProfilePicture, getUrlFromDirectPath } from '../Utils/messages-media.js';
import { getBinaryNodeChild } from '../WABinary/index.js';
import { makeGroupsSocket } from './groups.js';
import { makeNewsletterExtensions, toNewsletterServerIds, toNewsletterUserSettingInput } from './newsletter-extended.js';
import { executeWMexQuery as genericExecuteWMexQuery } from './mex.js';
const parseNewsletterCreateResponse = (response) => {
    const { id, thread_metadata: thread, viewer_metadata: viewer } = response;
    return {
        id: id,
        owner: undefined,
        name: thread.name.text,
        creation_time: parseInt(thread.creation_time, 10),
        description: thread.description.text,
        invite: thread.invite,
        subscribers: parseInt(thread.subscribers_count, 10),
        verification: thread.verification,
        picture: {
            id: thread.picture.id,
            directPath: thread.picture.direct_path
        },
        mute_state: viewer.mute
    };
};
const parseNewsletterMetadata = (result) => {
    if (typeof result !== 'object' || result === null) {
        return null;
    }
    if ('id' in result && typeof result.id === 'string') {
        return result;
    }
    if ('result' in result && typeof result.result === 'object' && result.result !== null && 'id' in result.result) {
        return result.result;
    }
    return null;
};
export { toNewsletterServerIds, toNewsletterUserSettingInput };
export const makeNewsletterSocket = (config) => {
    const sock = makeGroupsSocket(config);
    const { query, generateMessageTag } = sock;
    const executeWMexQuery = (variables, queryId, dataPath) => {
        return genericExecuteWMexQuery(variables, queryId, dataPath, query, generateMessageTag);
    };
    const newsletterUpdate = async (jid, updates) => {
        const variables = {
            newsletter_id: jid,
            updates: {
                ...updates,
                settings: null
            }
        };
        return executeWMexQuery(variables, QueryIds.UPDATE_METADATA, 'xwa2_newsletter_update');
    };
    const extended = makeNewsletterExtensions({
        query,
        generateMessageTag,
        executeWMexQuery: executeWMexQuery,
        newsletterUpdate,
        logger: config.logger
    });
    const { newsletterUserSetting, newsletterMetadataDetailed, newsletterFetchMessagesByKey, ...extraMethods } = extended;
    const newsletterMetadata = async (type, key, options = {}) => {
        return newsletterMetadataDetailed(type, key, options);
    };
    return {
        ...sock,
        ...extraMethods,
        executeWMexQuery,
        newsletterFetchAllSubscribe: async () => {
            return executeWMexQuery({}, '6388546374527196', 'xwa2_newsletter_subscribed');
        },
        newsletterAction: async (jid, type) => {
            await executeWMexQuery({ newsletter_id: jid }, type.toUpperCase(), `xwa2_newsletter_${type.toLowerCase()}`);
        },
        newsletterMultipleFollow: async (jids) => {
            for (const jid of jids.split(/\s+/).filter(Boolean)) {
                await executeWMexQuery({ newsletter_id: jid }, QueryIds.FOLLOW, XWAPaths.xwa2_newsletter_follow);
                await new Promise(resolve => setTimeout(resolve, 550));
            }
        },
        cekIDSaluran: async (url) => {
            const channelId = /(?:whatsapp\.com|wa\.me)\/channel\/([^/?#]+)/.exec(url)?.[1] ?? url;
            const result = await executeWMexQuery({
                // the current METADATA query id rejects the short variable set (Bad Request),
                // so every fetch_* flag is sent, same shape as newsletterMetadataDetailed
                fetch_creation_time: true,
                fetch_full_image: true,
                fetch_viewer_metadata: true,
                fetch_pinned_messages: false,
                fetch_status_metadata: false,
                fetch_wamo_sub: false,
                input: { key: channelId, type: 'INVITE' }
            }, QueryIds.METADATA, XWAPaths.xwa2_newsletter_metadata);
            const thread = result?.thread_metadata;
            const protobuf = result?.__protobuf;
            return {
                ...(protobuf ? { protobuf } : {}),
                id: result?.id,
                state: result?.state?.type,
                creation_time: Number(thread?.creation_time) || 0,
                name: thread?.name?.text,
                description: thread?.description?.text,
                invite: thread?.invite,
                picture: getUrlFromDirectPath(thread?.picture?.direct_path ?? ''),
                preview: getUrlFromDirectPath(thread?.preview?.direct_path ?? ''),
                subscribers: Number(thread?.subscribers_count) || 0,
                verification: thread?.verification,
                viewer_metadata: result?.viewer_metadata
            };
        },
        newsletterCreate: async (name, description) => {
            const variables = {
                input: {
                    name,
                    description: description ?? null
                }
            };
            const rawResponse = await executeWMexQuery(variables, QueryIds.CREATE, XWAPaths.xwa2_newsletter_create);
            return parseNewsletterCreateResponse(rawResponse);
        },
        newsletterUpdate,
        /**
         * `newsletterSubscribers(jid)` keeps the classic shape `{ subscribers }`.
         * Pass an options object (`{ count }`) to get the follower list instead.
         */
        newsletterSubscribers: async (jid, options) => {
            if (options) {
                return extended.newsletterFollowers(jid, options).then((response) => (response?.followers?.edges ?? []).map((edge) => ({
                    id: edge?.node?.id,
                    phoneNumber: edge?.node?.pn,
                    displayName: edge?.node?.display_name,
                    username: edge?.node?.username_info?.username,
                    role: edge?.role,
                    followTime: edge?.follow_time
                })));
            }
            const metadata = await newsletterMetadata('jid', jid);
            const count = metadata?.thread_metadata?.subscribers_count ?? metadata?.subscribers;
            return { subscribers: Number(count) || 0 };
        },
        newsletterMetadata,
        newsletterFollow: (jid) => {
            return executeWMexQuery({ newsletter_id: jid }, QueryIds.FOLLOW, XWAPaths.xwa2_newsletter_join_v2);
        },
        newsletterUnfollow: (jid) => {
            return executeWMexQuery({ newsletter_id: jid }, QueryIds.UNFOLLOW, XWAPaths.xwa2_newsletter_leave_v2);
        },
        newsletterMute: (jid) => newsletterUserSetting(jid, 'ADMIN_NOTIFICATIONS', true),
        newsletterUnmute: (jid) => newsletterUserSetting(jid, 'ADMIN_NOTIFICATIONS', false),
        newsletterUpdateName: async (jid, name) => {
            return await newsletterUpdate(jid, { name });
        },
        newsletterUpdateDescription: async (jid, description) => {
            return await newsletterUpdate(jid, { description });
        },
        newsletterUpdatePicture: async (jid, content) => {
            const { img } = await generateProfilePicture(content);
            return await newsletterUpdate(jid, { picture: img.toString('base64') });
        },
        newsletterRemovePicture: async (jid) => {
            return await newsletterUpdate(jid, { picture: '' });
        },
        newsletterReactMessage: async (jid, serverId, reaction) => {
            await query({
                tag: 'message',
                attrs: {
                    to: jid,
                    ...(reaction ? {} : { edit: '7' }),
                    type: 'reaction',
                    server_id: serverId,
                    id: generateMessageTag()
                },
                content: [
                    {
                        tag: 'reaction',
                        attrs: reaction ? { code: reaction } : {}
                    }
                ]
            });
        },
        newsletterFetchMessages: async (jid, count, since, after) => {
            const messageUpdateAttrs = {
                count: count.toString()
            };
            if (typeof since === 'number') {
                messageUpdateAttrs.since = since.toString();
            }
            if (after) {
                messageUpdateAttrs.after = after.toString();
            }
            const result = await query({
                tag: 'iq',
                attrs: {
                    id: generateMessageTag(),
                    type: 'get',
                    xmlns: 'newsletter',
                    to: jid
                },
                content: [
                    {
                        tag: 'message_updates',
                        attrs: messageUpdateAttrs
                    }
                ]
            });
            return result;
        },
        subscribeNewsletterUpdates: async (jid) => {
            const result = await query({
                tag: 'iq',
                attrs: {
                    id: generateMessageTag(),
                    type: 'set',
                    xmlns: 'newsletter',
                    to: jid
                },
                content: [{ tag: 'live_updates', attrs: {}, content: [] }]
            });
            const liveUpdatesNode = getBinaryNodeChild(result, 'live_updates');
            const duration = liveUpdatesNode?.attrs?.duration;
            return duration ? { duration: duration } : null;
        },
        newsletterAdminCount: async (jid) => {
            const response = await executeWMexQuery({ newsletter_id: jid }, QueryIds.ADMIN_COUNT, XWAPaths.xwa2_newsletter_admin_count);
            return response.admin_count;
        },
        newsletterChangeOwner: async (jid, newOwnerJid) => {
            await executeWMexQuery({ newsletter_id: jid, user_id: newOwnerJid }, QueryIds.CHANGE_OWNER, XWAPaths.xwa2_newsletter_change_owner);
        },
        newsletterDemote: async (jid, userJid) => {
            await executeWMexQuery({ newsletter_id: jid, user_id: userJid }, QueryIds.DEMOTE, XWAPaths.xwa2_newsletter_demote);
        },
        newsletterDelete: async (jid) => {
            await executeWMexQuery({ newsletter_id: jid }, QueryIds.DELETE, XWAPaths.xwa2_newsletter_delete_v2);
        }
    };
};
//# sourceMappingURL=newsletter.js.map