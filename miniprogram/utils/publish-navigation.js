let pendingRequest = null;

function isCircleId(value) {
    return typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(value);
}

function openPublish(circleId = '') {
    const request = { circleId };
    pendingRequest = request;
    const fail = () => {
        // 较早的跳转失败不能清除另一次跳转刚写入的目标。
        if (pendingRequest !== request) return;
        pendingRequest = null;
        wx.showToast({ title: '暂时无法打开发布页，请重试', icon: 'none' });
    };
    try {
        wx.switchTab({ url: '/pages/publish/publish', fail });
    } catch {
        fail();
    }
}

function takePublishRequest() {
    const request = pendingRequest;
    pendingRequest = null;
    return request;
}

module.exports = { isCircleId, openPublish, takePublishRequest };
