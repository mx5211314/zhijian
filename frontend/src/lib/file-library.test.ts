import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }))
vi.mock('./api', () => ({ http: mocks }))
import {
  fileLibrary,
  fileAccessLost,
  fileConflict,
  fileUncertain,
  fileSize,
  libraryFileProblem,
} from './file-library'
function failure(status?: number) {
  return new AxiosError(
    '请求失败',
    'ERR_BAD_RESPONSE',
    undefined,
    undefined,
    status
      ? {
          status,
          data: {},
          statusText: '',
          headers: new AxiosHeaders(),
          config: { headers: new AxiosHeaders() },
        }
      : undefined,
  )
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.get.mockResolvedValue({ data: { items: [] } })
  mocks.post.mockResolvedValue({ data: { id: 5 } })
})
describe('文件资料接口', () => {
  it('上传携带文件原字节和稳定请求编号，省略空关联', async () => {
    const file = new File(['资料内容'], '资料.txt', { type: 'text/plain' })
    expect(
      await fileLibrary.create(12, {
        file,
        title: '标题',
        description: '',
        category: 'REFERENCE',
        postId: null,
        activityId: 9,
        note: '',
        requestKey: 'stable-key',
      }),
    ).toEqual({ id: 5 })
    const [path, data, config] = mocks.post.mock.calls[0]!
    expect(path).toBe('/circles/12/files')
    expect(config.timeout).toBe(120000)
    expect(data).toBeInstanceOf(FormData)
    expect(await (data.get('file') as File).text()).toBe('资料内容')
    expect(data.get('activityId')).toBe('9')
    expect(data.has('postId')).toBe(false)
    expect(data.get('requestKey')).toBe('stable-key')
  })
  it('新版上传保留版本、说明和幂等键', async () => {
    await fileLibrary.version(4, 7, {
      file: new File(['新版'], '新版.txt'),
      note: '修正时间',
      revision: 3,
      requestKey: 'version-key',
    })
    const [path, data] = mocks.post.mock.calls[0]!
    expect(path).toBe('/circles/4/files/7/versions')
    expect(data.get('revision')).toBe('3')
    expect(data.get('note')).toBe('修正时间')
    expect(data.get('requestKey')).toBe('version-key')
  })
  it('列表与关联搜索传递圈子、筛选、游标和取消信号', async () => {
    const controller = new AbortController()
    await fileLibrary.list(
      6,
      { category: 'GUIDE', search: '预算_%', cursor: 8, postId: 1 },
      controller.signal,
    )
    expect(mocks.get).toHaveBeenLastCalledWith('/circles/6/files', {
      params: { category: 'GUIDE', search: '预算_%', cursor: 8, postId: 1 },
      signal: controller.signal,
    })
    await fileLibrary.references(6, 'activity', '出游', 10, controller.signal)
    expect(mocks.get).toHaveBeenLastCalledWith('/circles/6/files/references', {
      params: { kind: 'activity', search: '出游', cursor: 10 },
      signal: controller.signal,
    })
  })
  it('明确区分权限丢失、并发冲突和结果不确定', () => {
    for (const status of [401, 403, 404]) expect(fileAccessLost(failure(status))).toBe(true)
    expect(fileAccessLost(failure(500))).toBe(false)
    expect(fileConflict(failure(409))).toBe(true)
    expect(fileUncertain(failure())).toBe(true)
    expect(fileUncertain(failure(503))).toBe(true)
    expect(fileUncertain(failure(400))).toBe(false)
  })
})
describe('文件选择', () => {
  it('允许常用格式并拒绝空文件、过大文件和不支持的扩展名', () => {
    for (const extension of [
      'PDF',
      'docx',
      'xlsx',
      'pptx',
      'odt',
      'ods',
      'odp',
      'txt',
      'csv',
      'md',
    ])
      expect(libraryFileProblem({ name: '资料.' + extension, size: 1024 })).toBe('')
    expect(libraryFileProblem({ name: 'empty.txt', size: 0 })).toContain('非空')
    expect(libraryFileProblem({ name: 'large.txt', size: 8 * 1024 * 1024 + 1 })).toContain('8 MB')
    expect(libraryFileProblem({ name: 'run.exe', size: 1024 })).toContain('支持')
    expect(libraryFileProblem({ name: 'fake.docx.exe', size: 1024 })).toContain('支持')
  })
  it('文件大小保持易读', () => {
    expect(fileSize(12)).toBe('1 KB')
    expect(fileSize(2048)).toBe('2 KB')
    expect(fileSize(8 * 1024 * 1024)).toBe('8.0 MB')
  })
})
