export const SPAM_FLOWS = Object.freeze({
    Block: 'block_dialog',
    OverflowMenuBlock: 'overflow_menu_block',
    OverflowMenuReport: 'overflow_menu_report',
    MediaViewer: 'media_viewer',
    MessageMenu: 'message_menu',
    CommunityHome: 'community_home',
    AccountInfoReport: 'account_info_report',
    GroupInfoReport: 'group_info_report',
    GroupSpamBannerReport: 'group_spam_banner_report',
    OneToOneChatSpamBannerReport: '1_1_spam_banner_report',
    BizSpamBannerBlock: 'biz_spam_banner_block',
    ChatListBlock: 'chat_list_block',
    NotificationBlock: 'notification_block',
    StatusPostReport: 'status_post_report',
    NewsletterInfoReport: 'newsletter_info_report'
});
/** the places a report can start from (same values as SPAM_FLOWS) */
export const ReportType = SPAM_FLOWS;
export const ALL_WA_PATCH_NAMES = [
    'critical_block',
    'critical_unblock_low',
    'regular_high',
    'regular_low',
    'regular'
];
//# sourceMappingURL=Chat.js.map