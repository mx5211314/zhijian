import axios from 'axios'

export type ErrorCategory =
  | 'network' | 'authentication' | 'permission' | 'not-found' | 'conflict'
  | 'validation' | 'rate-limit' | 'server' | 'unknown'

const descriptions: Record<ErrorCategory, { title: string; advice: string }> = {
  network: { title: '网络连接失败', advice: '请检查网络连接后重试。' },
  authentication: { title: '登录验证未通过', advice: '请检查登录信息，或重新登录后再试。' },
  permission: { title: '权限不足', advice: '请确认当前账号仍有操作权限，再重新检查。' },
  'not-found': { title: '内容不存在或不可访问', advice: '内容可能已删除，或当前账号无法访问，请返回列表重新检查。' },
  conflict: { title: '操作冲突', advice: '内容状态已变化，请刷新并核对最新内容后再操作。' },
  validation: { title: '请检查输入内容', advice: '请修改输入或重新选择文件后再试。' },
  'rate-limit': { title: '操作过于频繁', advice: '请稍候，再点击重试。' },
  server: { title: '服务暂时不可用', advice: '请稍后重试；如持续失败，可提供请求编号反馈问题。' },
  unknown: { title: '操作未完成', advice: '请检查当前内容后重试。' },
}

export function errorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status
    const data: unknown = error.response?.data
    const body = data && typeof data === 'object' ? data as Record<string, unknown> : undefined
    const detail = body?.message
    if ([502, 503, 504].includes(status ?? 0) &&
      (typeof detail !== 'string' || !/[一-鿿]/.test(detail)))
      return '连接暂时不稳定，请稍后重试。写入结果尚未确认时，请先检查列表，避免重复提交。'
    if (typeof detail === 'string' && detail.trim()) {
      const id = body?.requestId
      const prefix = status === 403 && !/权限|无权/.test(detail) ? '权限不足：'
        : (status === 404 || status === 410) && !/不存在|不可访问/.test(detail) ? '内容不存在或不可访问：'
        : (status === 409 || status === 412) && !/冲突/.test(detail) ? '操作冲突：' : ''
      return prefix + detail + ((status ?? 0) >= 500 && typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)
        ? '（请求编号：' + id + '）' : '')
    }
    if (status === 401) return '登录验证未通过，请检查登录信息或重新登录。'
    if (status === 403) return '权限不足，当前账号无法进行此操作。'
    if (status === 404 || status === 410) return '内容不存在或不可访问，请返回列表重新检查。'
    if (status === 409 || status === 412) return '操作冲突，内容状态已变化，请刷新并核对后重试。'
    if (status === 413) return '照片超过上传限制，请重新选择或压缩后重试。'
    if (status === 429) return '操作过于频繁，请稍后重试。'
    if (status && status >= 500) return '服务暂时不可用，请稍后重试。'
    if (status === 400 || status === 422) return '请求内容未通过检查，请修改后重试。'
    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT')
      return '网络较慢，操作超时了。请先确认操作结果，再重试。'
    if (!error.response) return '暂时连接不上服务，请检查网络连接，稍后重试。'
  }
  if (error instanceof Error && /Request failed with status code 50[234]/.test(error.message))
    return '连接暂时不稳定，请稍后重试。'
  return error instanceof Error ? error.message : typeof error === 'string' && error.trim()
    ? error : '操作没有完成，请稍后重试。'
}

export function describeError(error: unknown) {
  const message = errorMessage(error)
  let category: ErrorCategory = 'unknown'
  if (axios.isAxiosError(error)) {
    const status = error.response?.status
    if (!error.response || [502, 503, 504].includes(status ?? 0)) category = 'network'
    else if (status === 401) category = 'authentication'
    else if (status === 403) category = 'permission'
    else if (status === 404 || status === 410) category = 'not-found'
    else if (status === 409 || status === 412) category = 'conflict'
    else if ([400, 413, 422].includes(status ?? 0)) category = 'validation'
    else if (status === 429) category = 'rate-limit'
    else if ((status ?? 0) >= 500) category = 'server'
  } else {
    if (/网络|连接|超时|50[234]/.test(message)) category = 'network'
    else if (/不存在|已删除|不可访问/.test(message)) category = 'not-found'
    else if (/权限|无权/.test(message)) category = 'permission'
    else if (/冲突|状态已变化|版本已变化/.test(message)) category = 'conflict'
  }
  // 请求编号用于排障，不让同一个错误因请求编号不同而反复提醒。
  const key = category + ':' + message.replace(/（请求编号：[0-9a-f-]{36}）/gi, '').trim()
  return { category, message, key, ...descriptions[category] }
}
