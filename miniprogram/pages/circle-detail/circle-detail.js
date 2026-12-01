const { getCircleDetail } = require('../../utils/mock-data');

Page({
    data: {
        detail: null,
        loading: true,
        notFound: false,
    },

    onLoad(options) {
        const id = options.id;
        const detail = getCircleDetail(id);
        if (detail) {
            this.setData({ detail, loading: false });
        } else {
            this.setData({ loading: false, notFound: true });
        }
    },

    goPublish() {
        wx.navigateTo({ url: '/pages/publish/publish' });
    },

    goBack() {
        wx.navigateBack();
    },
});
