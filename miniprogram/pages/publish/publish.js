const { getCircles } = require('../../utils/mock-data');

Page({
    data: {
        circles: [],
        circleNames: [],
        circleIndex: 0,
        title: '',
        body: '',
        occurredAt: '',
        location: '',
        submitting: false,
        error: '',
        result: null,
    },

    onLoad() {
        const circles = getCircles();
        const circleNames = circles.map((c) => c.name);
        this.setData({ circles, circleNames });
    },

    onCircleChange(event) {
        this.setData({ circleIndex: Number(event.detail.value) });
    },

    onTitleInput(event) {
        this.setData({ title: event.detail.value, error: '' });
    },

    onBodyInput(event) {
        this.setData({ body: event.detail.value, error: '' });
    },

    onDateChange(event) {
        this.setData({ occurredAt: event.detail.value });
    },

    onLocationInput(event) {
        this.setData({ location: event.detail.value });
    },

    submit() {
        const title = this.data.title.trim();
        const body = this.data.body.trim();
        if (!title) {
            this.setData({ error: '请填写标题' });
            return;
        }
        if (!body) {
            this.setData({ error: '请填写正文' });
            return;
        }

        this.setData({ submitting: true, error: '' });
        const circle = this.data.circles[this.data.circleIndex];
        setTimeout(() => {
            this.setData({
                submitting: false,
                result: {
                    circleName: circle.name,
                    title,
                    occurredAt: this.data.occurredAt || '未注明日期',
                },
            });
        }, 400);
    },

    reset() {
        this.setData({
            title: '',
            body: '',
            occurredAt: '',
            location: '',
            result: null,
            error: '',
            circleIndex: 0,
        });
    },
});
