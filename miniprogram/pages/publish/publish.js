const { getCircles } = require('../../utils/mock-data');
const { isCircleId, takePublishRequest } = require('../../utils/publish-navigation');

Page({
    data: {
        circles: [],
        circleNames: ['请选择圈子'],
        circleIndex: -1,
        pickerIndex: 0,
        selectedCircleName: '',
        title: '',
        body: '',
        occurredAt: '',
        location: '',
        submitting: false,
        error: '',
        notice: '',
        result: null,
    },

    onLoad() {
        this.refreshCircles();
    },

    onShow() {
        const request = takePublishRequest();
        if (this.data.submitting) {
            if (request) this.setData({ notice: '正在完成本地演示，未更改圈子或内容。' });
            return;
        }
        this.refreshCircles();
        if (!request) return;
        if (this.data.result) this.reset();
        if ([this.data.title, this.data.body, this.data.occurredAt, this.data.location].some(Boolean)) {
            const notice = this.data.selectedCircleName
                ? '已保留未完成的草稿和原圈子「' + this.data.selectedCircleName + '」，未自动改投。'
                : '已保留未完成的草稿，请手动确认目标圈子。';
            this.setData({ notice });
            return;
        }
        const index = isCircleId(request.circleId)
            ? this.data.circles.findIndex((circle) => circle.id === request.circleId)
            : -1;
        this.setData({
            circleIndex: index,
            pickerIndex: index + 1,
            selectedCircleName: index >= 0 ? this.data.circles[index].name : '',
            notice: '',
            error: request.circleId && index < 0 ? '目标圈子不存在，请手动选择圈子。' : '',
        });
    },

    refreshCircles() {
        const selected = this.data.circles[this.data.circleIndex];
        const circles = getCircles();
        const circleIndex = selected ? circles.findIndex((circle) => circle.id === selected.id) : -1;
        this.setData({
            circles,
            circleNames: ['请选择圈子', ...circles.map((circle) => circle.name)],
            circleIndex,
            pickerIndex: circleIndex + 1,
            selectedCircleName: circleIndex >= 0 ? circles[circleIndex].name : '',
        });
        if (selected && circleIndex < 0) {
            this.setData({ error: '原圈子已不可用，请手动选择圈子。' });
        }
    },

    onCircleChange(event) {
        if (this.data.submitting) return;
        const pickerIndex = Number(event.detail.value);
        const circle = Number.isInteger(pickerIndex) && pickerIndex > 0
            ? this.data.circles[pickerIndex - 1]
            : null;
        this.setData({
            circleIndex: circle ? pickerIndex - 1 : -1,
            pickerIndex: circle ? pickerIndex : 0,
            selectedCircleName: circle ? circle.name : '',
            error: '',
            notice: '',
        });
    },

    onTitleInput(event) {
        if (this.data.submitting) return;
        this.setData({ title: event.detail.value, error: '' });
    },

    onBodyInput(event) {
        if (this.data.submitting) return;
        this.setData({ body: event.detail.value, error: '' });
    },

    onDateChange(event) {
        if (this.data.submitting) return;
        this.setData({ occurredAt: event.detail.value, error: '' });
    },

    onLocationInput(event) {
        if (this.data.submitting) return;
        this.setData({ location: event.detail.value, error: '' });
    },

    submit() {
        if (this.data.submitting || this.data.result) return;
        const circle = this.data.circles[this.data.circleIndex];
        if (!circle) {
            this.setData({ error: '请先选择目标圈子' });
            return;
        }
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

        // 只生成本地结果，并使用点击提交时的快照，不读取之后变化的表单。
        const result = {
            circleId: circle.id,
            circleName: circle.name,
            title,
            occurredAt: this.data.occurredAt || '未注明日期',
        };
        this.setData({ submitting: true, error: '', notice: '' });
        this.submissionTimer = setTimeout(() => {
            this.submissionTimer = null;
            this.setData({
                submitting: false,
                result,
                notice: '',
            });
        }, 400);
    },

    reset() {
        if (this.data.submitting) return;
        this.setData({
            title: '',
            body: '',
            occurredAt: '',
            location: '',
            result: null,
            error: '',
            notice: '',
            circleIndex: -1,
            pickerIndex: 0,
            selectedCircleName: '',
        });
    },

    onUnload() {
        if (this.submissionTimer != null) {
            clearTimeout(this.submissionTimer);
            this.submissionTimer = null;
        }
    },
});
