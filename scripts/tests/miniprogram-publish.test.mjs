import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const miniRoot = resolve(root, 'miniprogram');
const input = (value) => ({ detail: { value } });
const snapshot = (value) => JSON.parse(JSON.stringify(value));

function environment() {
    const cache = new Map();
    const definitions = new Map();
    const switches = [];
    const navigations = [];
    const toasts = [];
    const timers = new Map();
    let sequence = 0;
    let mockCircles;
    const wx = {
        switchTab: (options) => switches.push(options),
        navigateTo: (options) => navigations.push(options),
        navigateBack: () => {},
        stopPullDownRefresh: () => {},
        showToast: (options) => toasts.push(options),
    };

    function load(file) {
        const filename = resolve(miniRoot, file);
        if (cache.has(filename)) return cache.get(filename);
        const module = { exports: {} };
        const context = {
            module,
            exports: module.exports,
            require: (specifier) => {
                assert.ok(specifier.startsWith('.'), '小程序只加载本地模块');
                const target = resolve(dirname(filename), specifier + '.js');
                if (mockCircles && target === resolve(miniRoot, 'utils/mock-data.js')) {
                    return { getCircles: () => mockCircles };
                }
                return load(target);
            },
            Page: (definition) => definitions.set(filename, definition),
            wx,
            setTimeout: (callback) => {
                const id = ++sequence;
                timers.set(id, callback);
                return id;
            },
            clearTimeout: (id) => timers.delete(id),
        };
        runInNewContext(readFileSync(filename, 'utf8'), context, { filename });
        cache.set(filename, module.exports);
        return module.exports;
    }

    function page(file) {
        load(file);
        const definition = definitions.get(resolve(miniRoot, file));
        assert.ok(definition, '页面必须注册 Page');
        return {
            ...definition,
            data: snapshot(definition.data),
            setData(update) { Object.assign(this.data, snapshot(update)); },
        };
    }

    function publish() {
        const instance = page('pages/publish/publish.js');
        instance.onLoad();
        return instance;
    }

    function completeTimers() {
        const callbacks = [...timers.values()];
        timers.clear();
        for (const callback of callbacks) callback();
    }

    return {
        load, page, publish, wx, switches, navigations, toasts, timers, completeTimers,
        navigation: () => load('utils/publish-navigation.js'),
        setCircles: (circles) => { mockCircles = snapshot(circles); },
    };
}

test('首次从详情进入发布标签页，使用已校验的目标而不是详情对象的隐式字段', () => {
    const env = environment();
    const detail = env.page('pages/circle-detail/circle-detail.js');
    detail.onLoad({ id: 'c3' });
    assert.equal(detail.data.circleId, 'c3');
    assert.equal(detail.data.detail.id, undefined);
    detail.goPublish();
    assert.equal(env.switches[0].url, '/pages/publish/publish');
    assert.equal(env.navigations.length, 0);
    const publish = env.publish();
    assert.equal(publish.data.circleIndex, -1);
    publish.onShow();
    assert.equal(publish.data.circles[publish.data.circleIndex].id, 'c3');
    assert.equal(publish.data.selectedCircleName, '孩子的成长');
    assert.equal(env.navigation().takePublishRequest(), null);
});

test('首页写作入口使用 switchTab，直接进入不静默默认第一圈子', () => {
    const env = environment();
    env.page('pages/index/index.js').goPublish();
    assert.equal(env.switches[0].url, '/pages/publish/publish');
    const publish = env.publish();
    publish.onShow();
    assert.equal(publish.data.circleIndex, -1);
    assert.equal(publish.data.pickerIndex, 0);
    assert.equal(publish.data.selectedCircleName, '');
    publish.onTitleInput(input('没有目标的记录'));
    publish.onBodyInput(input('正文已经填写，但未确认范围。'));
    publish.submit();
    assert.equal(publish.data.error, '请先选择目标圈子');
    assert.equal(env.timers.size, 0);
});

test('反复进入标签页每次消费新目标，没有新请求时保留手动选择', () => {
    const env = environment();
    const publish = env.publish();
    const navigation = env.navigation();
    navigation.openPublish('c1');
    publish.onShow();
    navigation.openPublish('c4');
    publish.onShow();
    assert.equal(publish.data.circles[publish.data.circleIndex].id, 'c4');
    publish.onCircleChange(input('2'));
    publish.onShow();
    assert.equal(publish.data.circles[publish.data.circleIndex].id, 'c2');
    navigation.openPublish();
    publish.onShow();
    assert.equal(publish.data.circleIndex, -1);
});

for (const [handler, value] of [
    ['onTitleInput', '保留标题'], ['onBodyInput', '保留正文'],
    ['onDateChange', '2026-12-15'], ['onLocationInput', '保留地点'],
]) {
    test('跨圈返回保留草稿与原范围：' + handler, () => {
        const env = environment();
        const publish = env.publish();
        env.navigation().openPublish('c2');
        publish.onShow();
        publish[handler](input(value));
        const before = snapshot(publish.data);
        env.navigation().openPublish('c4');
        publish.onShow();
        for (const field of ['title', 'body', 'occurredAt', 'location', 'circleIndex', 'pickerIndex']) {
            assert.equal(publish.data[field], before[field]);
        }
        assert.match(publish.data.notice, /原圈子「大学室友」/);
        publish.onShow();
        assert.match(publish.data.notice, /未自动改投/);
        assert.equal(env.navigation().takePublishRequest(), null);
    });
}

test('尚未选择圈子的草稿跨页返回仍要求手动确认，不自动改投', () => {
    const env = environment();
    const publish = env.publish();
    publish.onTitleInput(input('先写下的小事'));
    env.navigation().openPublish('c3');
    publish.onShow();
    assert.equal(publish.data.circleIndex, -1);
    assert.equal(publish.data.title, '先写下的小事');
    assert.match(publish.data.notice, /手动确认目标圈子/);
});

test('不存在、错误类型和危险路径目标清空预选，要求手动选择', () => {
    const env = environment();
    const publish = env.publish();
    for (const invalid of ['c404', '../c1', 'c1?circle=c2', {}, 1]) {
        env.navigation().openPublish('c2');
        publish.onShow();
        env.navigation().openPublish(invalid);
        publish.onShow();
        assert.equal(publish.data.circleIndex, -1);
        assert.equal(publish.data.pickerIndex, 0);
        assert.equal(publish.data.selectedCircleName, '');
        assert.match(publish.data.error, /目标圈子不存在/);
    }
});

test('详情拒绝缺失和不存在的 ID，也不会把对象原型字段当圈子', () => {
    const env = environment();
    for (const id of [undefined, 'c404', 'constructor', '__proto__', '../c1']) {
        const detail = env.page('pages/circle-detail/circle-detail.js');
        detail.onLoad({ id });
        assert.equal(detail.data.notFound, true);
        assert.equal(detail.data.circleId, '');
        detail.goPublish();
    }
    assert.equal(env.switches.length, 0);
});

test('跳转失败清除本次目标，发布页之后直接进入不会收到旧目标', () => {
    const env = environment();
    env.navigation().openPublish('c2');
    env.switches[0].fail();
    const publish = env.publish();
    publish.onShow();
    assert.equal(publish.data.circleIndex, -1);
    assert.match(env.toasts[0].title, /请重试/);
});

test('较早跳转失败不清除较新目标，API 同步异常也会清理请求', () => {
    const env = environment();
    env.navigation().openPublish('c1');
    env.navigation().openPublish('c4');
    env.switches[0].fail();
    assert.equal(env.toasts.length, 0);
    const publish = env.publish();
    publish.onShow();
    assert.equal(publish.data.selectedCircleName, '读书会');
    env.wx.switchTab = () => { throw new Error('模拟导航异常'); };
    env.navigation().openPublish('c2');
    assert.equal(env.navigation().takePublishRequest(), null);
});

test('选择器占位项与第一个圈子分离，非法下标不能发布', () => {
    const env = environment();
    const publish = env.publish();
    assert.equal(publish.data.circleNames[0], '请选择圈子');
    publish.onCircleChange(input('1'));
    assert.equal(publish.data.circleIndex, 0);
    assert.equal(publish.data.selectedCircleName, '周末徒步');
    for (const value of ['0', '-1', '999', '1.5', 'wrong']) {
        publish.onCircleChange(input(value));
        assert.equal(publish.data.circleIndex, -1);
        assert.equal(publish.data.pickerIndex, 0);
        assert.equal(publish.data.selectedCircleName, '');
    }
});

test('刷新圈子列表按 ID 保留选择，原目标消失保留草稿并要求重选', () => {
    const env = environment();
    const circles = [{ id: 'c1', name: '圈子一' }, { id: 'c2', name: '圈子二' }];
    env.setCircles(circles);
    const publish = env.publish();
    publish.onCircleChange(input('2'));
    publish.onTitleInput(input('仍然属于圈子二'));
    env.setCircles([...circles].reverse());
    publish.onShow();
    assert.equal(publish.data.circleIndex, 0);
    assert.equal(publish.data.selectedCircleName, '圈子二');
    env.setCircles([circles[0]]);
    publish.onShow();
    assert.equal(publish.data.circleIndex, -1);
    assert.equal(publish.data.title, '仍然属于圈子二');
    assert.match(publish.data.error, /原圈子已不可用/);
});

test('空圈子列表和纯空白标题正文不会生成演示结果', () => {
    const env = environment();
    env.setCircles([]);
    const empty = env.publish();
    empty.onShow();
    empty.submit();
    assert.equal(empty.data.circleIndex, -1);
    assert.equal(env.timers.size, 0);
    env.setCircles([{ id: 'c1', name: '圈子一' }]);
    empty.onShow();
    empty.onCircleChange(input('1'));
    empty.onTitleInput(input('  '));
    empty.submit();
    assert.equal(empty.data.error, '请填写标题');
    empty.onTitleInput(input('标题'));
    empty.onBodyInput(input('  '));
    empty.submit();
    assert.equal(empty.data.error, '请填写正文');
    assert.equal(env.timers.size, 0);
});

test('提交中拒绝改投、表单变化和重复提交，使用点击时的结果快照', () => {
    const env = environment();
    const publish = env.publish();
    env.navigation().openPublish('c2');
    publish.onShow();
    publish.onTitleInput(input('  演示标题  '));
    publish.onBodyInput(input('演示正文'));
    publish.onDateChange(input('2026-12-15'));
    publish.onLocationInput(input('原地点'));
    publish.submit();
    assert.equal(publish.data.submitting, true);
    const before = snapshot(publish.data);
    env.navigation().openPublish('c4');
    publish.onShow();
    publish.onCircleChange(input('4'));
    publish.onTitleInput(input('不应覆盖标题'));
    publish.onBodyInput(input('不应覆盖正文'));
    publish.onDateChange(input('2026-12-16'));
    publish.onLocationInput(input('不应覆盖地点'));
    publish.reset();
    publish.submit();
    for (const field of ['title', 'body', 'occurredAt', 'location', 'circleIndex', 'pickerIndex']) {
        assert.equal(publish.data[field], before[field]);
    }
    assert.equal(env.timers.size, 1);
    assert.match(publish.data.notice, /未更改圈子/);
    // 即使发生外部数据变更，结果也不重新读取可变的表单。
    publish.data.occurredAt = '2099-01-01';
    env.completeTimers();
    assert.deepEqual(snapshot(publish.data.result), {
        circleId: 'c2', circleName: '大学室友', title: '演示标题', occurredAt: '2026-12-15',
    });
    assert.equal(publish.data.submitting, false);
    assert.equal(publish.data.notice, '');
    assert.equal(env.navigation().takePublishRequest(), null);
});

test('演示结果返回时保留，从另一圈子重新写作时清空旧内容并定位新目标', () => {
    const env = environment();
    const publish = env.publish();
    publish.onCircleChange(input('1'));
    publish.onTitleInput(input('已经完成的记录'));
    publish.onBodyInput(input('旧正文'));
    publish.submit();
    env.completeTimers();
    const result = snapshot(publish.data.result);
    publish.onShow();
    assert.deepEqual(snapshot(publish.data.result), result);
    publish.submit();
    assert.equal(env.timers.size, 0);
    env.navigation().openPublish('c3');
    publish.onShow();
    assert.equal(publish.data.result, null);
    assert.equal(publish.data.title, '');
    assert.equal(publish.data.body, '');
    assert.equal(publish.data.selectedCircleName, '孩子的成长');
    publish.reset();
    assert.equal(publish.data.circleIndex, -1);
    assert.equal(publish.data.selectedCircleName, '');
});

test('页面卸载取消本地计时器，不再写入已销毁的页面', () => {
    const env = environment();
    const publish = env.publish();
    publish.onCircleChange(input('1'));
    publish.onTitleInput(input('不会完成的记录'));
    publish.onBodyInput(input('卸载后不要回调'));
    publish.submit();
    publish.onUnload();
    assert.equal(env.timers.size, 0);
    env.completeTimers();
    assert.equal(publish.data.result, null);
});

test('五页路径、标签页、WXML 事件、资源与演示说明全部可静态解析', () => {
    const app = JSON.parse(readFileSync(resolve(miniRoot, 'app.json'), 'utf8'));
    assert.equal(app.pages.length, 5);
    assert.ok(app.tabBar.list.some((item) => item.pagePath === 'pages/publish/publish'));
    for (const path of app.pages) {
        const env = environment();
        const page = env.page(path + '.js');
        const wxml = readFileSync(resolve(miniRoot, path + '.wxml'), 'utf8');
        JSON.parse(readFileSync(resolve(miniRoot, path + '.json'), 'utf8'));
        assert.ok(existsSync(resolve(miniRoot, path + '.wxss')));
        for (const [, handler] of wxml.matchAll(/(?:bind|catch)(?:tap|input|change|submit)="([a-zA-Z]\w*)"/g)) {
            assert.equal(typeof page[handler], 'function', path + ': ' + handler);
        }
        for (const [, resource] of wxml.matchAll(/src="(\/assets\/[^\"]+)"/g)) {
            const file = resolve(miniRoot, '.' + resource);
            assert.ok(existsSync(file), '缺少本地资源：' + resource);
            assert.ok(readFileSync(file).length > 100);
        }
    }
    const publish = readFileSync(resolve(miniRoot, 'pages/publish/publish.wxml'), 'utf8');
    assert.match(publish, /本地演示 · 数据不上传、不保存到服务器/);
    assert.match(publish, /演示目标/);
    assert.match(publish, /本地演示已完成/);
    assert.match(publish, /disabled="{{submitting \|\| circles.length === 0}}"/);
    assert.match(publish, /value="{{pickerIndex}}"/);
    assert.match(readFileSync(resolve(miniRoot, 'pages/profile/profile.wxml'), 'utf8'), /暂未接入/);
    assert.match(readFileSync(resolve(miniRoot, 'pages/index/index.wxml'), 'utf8'), /bindtap="goPublish"/);
});
