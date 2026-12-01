Page({
    data: {
        profile: {
            name: '小林',
            avatarText: '林',
            bio: '记录生活里值得留住的瞬间',
        },
        stats: [
            { key: 'circles', value: 4, label: '圈子' },
            { key: 'posts', value: 12, label: '记录' },
            { key: 'photos', value: 36, label: '照片' },
        ],
        menuGroups: [
            {
                key: 'content',
                items: [
                    { key: 'my-posts', text: '我的记录', path: '' },
                    { key: 'drafts', text: '我的草稿', path: '' },
                    { key: 'bookmarks', text: '我的收藏', path: '' },
                ],
            },
            {
                key: 'social',
                items: [
                    { key: 'notifications', text: '消息通知', path: '' },
                    { key: 'join-requests', text: '入圈申请', path: '' },
                ],
            },
            {
                key: 'settings',
                items: [
                    { key: 'security', text: '账号安全', path: '' },
                    { key: 'privacy', text: '隐私与使用说明', path: '' },
                ],
            },
        ],
    },

    handleMenuTap(event) {
        const path = event.currentTarget.dataset.path;
        if (!path) {
            wx.showToast({ title: '该功能将在后续模块接入', icon: 'none' });
            return;
        }
        wx.navigateTo({
            url: path,
            fail: () => wx.showToast({ title: '页面暂未开放', icon: 'none' }),
        });
    },
});
