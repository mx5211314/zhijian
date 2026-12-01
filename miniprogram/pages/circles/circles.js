const { getCircles } = require('../../utils/mock-data');

Page({
    data: {
        circles: [],
        loading: true,
    },

    onLoad() {
        this.loadCircles();
    },

    onShow() {
        if (this.data.circles.length === 0) this.loadCircles();
    },

    onPullDownRefresh() {
        this.loadCircles(() => wx.stopPullDownRefresh());
    },

    loadCircles(done) {
        setTimeout(() => {
            this.setData({ circles: getCircles(), loading: false });
            if (done) done();
        }, 250);
    },

    openCircle(event) {
        const id = event.currentTarget.dataset.id;
        wx.navigateTo({ url: '/pages/circle-detail/circle-detail?id=' + id });
    },
});
