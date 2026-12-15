const { getCircleDetail } = require('../../utils/mock-data');
const { isCircleId, openPublish } = require('../../utils/publish-navigation');

Page({
    data: {
        detail: null,
        circleId: '',
        loading: true,
        notFound: false,
    },

    onLoad(options = {}) {
        const id = options.id;
        const detail = isCircleId(id) ? getCircleDetail(id) : null;
        this.setData({ detail, circleId: detail ? id : '', loading: false, notFound: !detail });
    },

    goPublish() {
        if (!this.data.circleId || !this.data.detail) return;
        openPublish(this.data.circleId);
    },

    goBack() {
        wx.navigateBack();
    },
});
