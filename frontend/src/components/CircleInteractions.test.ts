import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import { createRenderer, h, nextTick, reactive, ssrContextKey, type Ref } from 'vue'
import CirclePolls from './CirclePolls.vue'
import PollCard from './PollCard.vue'
import CirclePins from './CirclePins.vue'
import { commentThreads, interactionLabel } from '../lib/circle-interactions'
import { contentFromRemote, contentSignature } from '../lib/local-drafts'
import type { CirclePoll, Comment, CreatePost, Post } from '../types'

const mocks = vi.hoisted(() => ({ polls: vi.fn(), poll: vi.fn(), createPoll: vi.fn(), vote: vi.fn(), pins: vi.fn(), orderPins: vi.fn(), message: vi.fn() }))
vi.mock('../lib/circle-interactions', async (original) => ({ ...await original<typeof import('../lib/circle-interactions')>(), interactions: mocks }))
vi.mock('../lib/api', () => ({ http: {}, errorMessage: (error: Error) => error.message }))
vi.mock('../stores/space', () => ({ useSpaceStore: () => ({ refreshKey: 0, message: mocks.message }) }))
vi.mock('./BaseModal.vue', () => ({ default: {} }))
const renderer = createRenderer<object, object>({ patchProp() {}, insert() {}, remove() {}, createElement: () => ({}), createText: () => ({}), createComment: () => ({}), setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null })
const unmounts: (() => void)[] = []
function mount<T>(component: typeof CirclePolls | typeof PollCard | typeof CirclePins, props: Record<string, unknown>) {
  let state!: T
  const emit = vi.fn()
  const app = renderer.createApp({ setup() { state = component.setup!(props as never, { expose() {}, emit } as never) as unknown as T; return () => h('div') } })
  app.provide(ssrContextKey, { modules: new Set() }); app.mount({}); unmounts.push(() => app.unmount())
  return { state, emit }
}
function poll(id = 1): CirclePoll {
  return { id, circleId: 7, creator: { id: 1, username: 'owner', displayName: '圈主', bio: '', avatarColor: 'sage' }, question: '周末去哪', multiple: true, closesAt: '2026-11-27T10:00:00Z', allowChange: true, resultsVisibility: 'AFTER_VOTE', closed: false, resultsVisible: false, options: [{ id: 11, label: '山里', voteCount: null }, { id: 12, label: '海边', voteCount: null }], participantCount: null, myOptionIds: [], ballotRevision: 0, canVote: true }
}
function page(ids: number[], nextCursor?: number) { return { items: ids.map(poll), nextCursor } }
function denied(status: number) { return new AxiosError('权限已变化', undefined, undefined, undefined, { status, data: {}, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } }) }
async function flush() { await Promise.resolve(); await nextTick(); await Promise.resolve(); await nextTick() }
beforeEach(() => {
  vi.clearAllMocks(); vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-26T02:00:00Z'))
  mocks.polls.mockResolvedValue(page([])); mocks.createPoll.mockResolvedValue(poll()); mocks.pins.mockResolvedValue([])
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => { unmounts.splice(0).forEach(unmount => unmount()); vi.restoreAllMocks(); vi.useRealTimers() })
type ListState = { polls: Ref<CirclePoll[]>; cursor: Ref<number | undefined>; error: Ref<string>; retryMore: Ref<boolean>; editor: Ref<boolean>; question: Ref<string>; options: Ref<string[]>; closesAt: Ref<string>; formError: Ref<string>; load: (more?: boolean) => Promise<void>; create: () => Promise<void>; open: () => void }
type CardState = { selected: Ref<number[]>; expired: Ref<boolean>; error: Ref<string>; choose: (id: number) => void; submit: () => Promise<void>; refresh: () => Promise<void> }

describe('投票列表和创建', () => {
  it('翻页失败保留已读结果、游标与重试方式，重试去重', async () => {
    mocks.polls.mockResolvedValueOnce(page([3, 2], 2))
    const { state } = mount<ListState>(CirclePolls, reactive({ circleId: 7 }))
    await flush(); mocks.polls.mockRejectedValueOnce(new Error('下一页中断')); await state.load(true)
    expect(state.polls.value.map(p => p.id)).toEqual([3, 2]); expect(state.cursor.value).toBe(2); expect(state.retryMore.value).toBe(true)
    mocks.polls.mockResolvedValueOnce(page([2, 1])); await state.load(state.retryMore.value)
    expect(state.polls.value.map(p => p.id)).toEqual([3, 2, 1]); expect(mocks.polls).toHaveBeenLastCalledWith(7, 2, expect.any(AbortSignal))
  })
  it('翻页返回权限失效时清除旧投票', async () => {
    mocks.polls.mockResolvedValueOnce(page([1], 1)); const { state } = mount<ListState>(CirclePolls, reactive({ circleId: 7 }))
    await flush(); mocks.polls.mockRejectedValueOnce(denied(404)); await state.load(true)
    expect(state.polls.value).toEqual([]); expect(state.cursor.value).toBeUndefined(); expect(state.retryMore.value).toBe(false)
  })
  it('切圈时迟到请求不能恢复前一个圈子的投票', async () => {
    const props = reactive({ circleId: 7 }); const { state } = mount<ListState>(CirclePolls, props); await flush()
    let finish!: (value: ReturnType<typeof page>) => void
    mocks.polls.mockReturnValueOnce(new Promise<ReturnType<typeof page>>(done => { finish = done })); const old = state.load()
    mocks.polls.mockResolvedValueOnce(page([8])); props.circleId = 8; await flush(); finish(page([7])); await old
    expect(state.polls.value.map(p => p.id)).toEqual([8])
  })
  it('北京时间转换明确，未知提交重试复用原幂等键', async () => {
    const { state } = mount<ListState>(CirclePolls, reactive({ circleId: 7 })); state.open(); state.question.value = '聚会'; state.options.value = ['山里', '海边']; state.closesAt.value = '2026-11-27T18:00'; await flush()
    mocks.createPoll.mockRejectedValueOnce(new Error('响应中断')); await state.create(); const original = mocks.createPoll.mock.calls[0]![1]
    expect(original.closesAt).toBe('2026-11-27T10:00:00.000Z'); expect(original.requestKey).toMatch(/^[0-9a-f-]{36}$/)
    await state.create(); expect(mocks.createPoll.mock.calls[1]![1]).toEqual(original)
  })
  it('过去截止时间与重复选项在提交前拦截', async () => {
    const { state } = mount<ListState>(CirclePolls, reactive({ circleId: 7 })); state.open(); state.closesAt.value = '2026-11-25T18:00'; await state.create(); expect(state.formError.value).toContain('晚于现在')
    state.closesAt.value = '2026-11-27T18:00'; state.question.value = '聚会'; state.options.value = ['山里', ' 山里 ']; await state.create(); expect(state.formError.value).toContain('不同选项'); expect(mocks.createPoll).not.toHaveBeenCalled()
  })
})
describe('选票和投票截止', () => {
  it('多选提交传当前版本，服务端冲突保留本机选择', async () => {
    const { state } = mount<CardState>(PollCard, reactive({ poll: poll() })); state.choose(11); state.choose(12); mocks.vote.mockRejectedValueOnce(denied(409)); await state.submit()
    expect(mocks.vote).toHaveBeenCalledWith(7, 1, [11, 12], 0); expect(state.selected.value).toEqual([11, 12]); expect(state.error.value).toBe('权限已变化')
  })
  it('单选切换只保留一个选项，禁止改票不发送请求', async () => {
    const props = reactive({ poll: { ...poll(), multiple: false } }); const { state } = mount<CardState>(PollCard, props); state.choose(11); state.choose(12); expect(state.selected.value).toEqual([12])
    props.poll = { ...props.poll, myOptionIds: [11], canVote: false }; await flush(); state.choose(12); await state.submit(); expect(state.selected.value).toEqual([11]); expect(mocks.vote).not.toHaveBeenCalled()
  })
  it('客户端到期后立即停止提交，最终截止由后端判断', async () => {
    const props = reactive({ poll: { ...poll(), closesAt: '2026-11-26T02:00:01Z' } }); const { state } = mount<CardState>(PollCard, props); state.choose(11); await vi.advanceTimersByTimeAsync(1200); await state.submit(); expect(state.expired.value).toBe(true); expect(mocks.vote).not.toHaveBeenCalled()
  })
  it('刷新出现权限失效时要求父列表移除内容', async () => {
    const { state, emit } = mount<CardState>(PollCard, reactive({ poll: poll() })); mocks.poll.mockRejectedValueOnce(denied(404)); await state.refresh(); expect(emit).toHaveBeenCalledWith('unavailable', 1)
  })
  it('刷新投票统计时保留尚未提交的改票草稿', async () => {
    const props = reactive({ poll: { ...poll(), myOptionIds: [11], resultsVisible: true, participantCount: 2 } })
    const { state } = mount<CardState>(PollCard, props)
    state.choose(12)
    mocks.poll.mockResolvedValueOnce({ ...props.poll, participantCount: 3, options: props.poll.options.map(option => ({ ...option, voteCount: 2 })) })
    await state.refresh()
    props.poll = { ...props.poll, participantCount: 3, options: props.poll.options.map(option => ({ ...option, voteCount: 2 })) }
    await flush()
    expect(state.selected.value).toEqual([11, 12])
  })
})
describe('讨论归组和本机提及数据', () => {
  const user = { id: 1, username: 'owner', displayName: '圈友', bio: '', avatarColor: 'sage' as const }
  function comment(id: number, threadRootId?: number): Comment { return { id, author: user, body: '正文', createdAt: '', canDelete: true, canEdit: true, revision: 0, threadRootId } }
  it('回复保留根讨论，根评论被移除也不丢掉其余回复', () => {
    const threads = commentThreads([comment(2), comment(3, 1), comment(4, 2)])
    expect(threads.map(t => t.id)).toEqual([1, 2]); expect(threads[0]!.root).toBeUndefined(); expect(threads[0]!.replies.map(c => c.id)).toEqual([3]); expect(threads[1]!.root?.id).toBe(2)
  })
  it('通知文案区分回复和三种提及位置', () => {
    expect(interactionLabel({ kind: 'REPLY' })).toContain('回复'); expect(interactionLabel({ kind: 'MENTION', targetType: 'COMMENT' })).toContain('评论中'); expect(interactionLabel({ kind: 'MENTION', targetType: 'CONTRIBUTION' })).toContain('补充回忆中'); expect(interactionLabel({ kind: 'MENTION', targetType: 'POST' })).toContain('记录中')
  })
  it('只改提及也被识别为未同步内容，云端恢复保留选择', () => {
    const content: CreatePost = { kind: 'MEMORY', visibility: 'CIRCLE', circleId: 7, title: '标题', body: '正文', timeLabel: '', location: '', linkUrl: '', mediaIds: [], mentionUserIds: [] }
    expect(contentSignature(content)).not.toBe(contentSignature({ ...content, mentionUserIds: [2] })); expect(contentSignature({ ...content, mentionUserIds: [2, 3] })).toBe(contentSignature({ ...content, mentionUserIds: [3, 2] }))
    const remote = { ...content, id: 1, author: user, images: [], mentions: [{ id: 2, displayName: '朋友' }] } as unknown as Post
    expect(contentFromRemote(remote).mentionUserIds).toEqual([2])
  })
})
