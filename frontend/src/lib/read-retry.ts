import axios from 'axios'

/** 只重试读取，不把未知结果的发布、注册或验证码申请重放。 */
export function canRetryRead(error: unknown): boolean {
  if (!axios.isAxiosError(error) || axios.isCancel(error)) return false
  const method = error.config?.method?.toLowerCase()
  if (method !== 'get' && method !== 'head') return false
  if (error.config?.signal?.aborted) return false
  return (
    [502, 503, 504].includes(error.response?.status ?? 0) ||
    (!error.response &&
      ['ERR_NETWORK', 'ECONNRESET', 'ECONNABORTED', 'ETIMEDOUT'].includes(error.code ?? ''))
  )
}
export function waitForReadRetry(
  ms: number,
  signal?: { aborted?: boolean; addEventListener?: Function; removeEventListener?: Function },
): Promise<void> {
  return new Promise((done, fail) => {
    if (signal?.aborted) {
      fail(new axios.CanceledError())
      return
    }
    const cancel = () => {
      clearTimeout(timer)
      signal?.removeEventListener?.('abort', cancel)
      fail(new axios.CanceledError())
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener?.('abort', cancel)
      done()
    }, ms)
    signal?.addEventListener?.('abort', cancel, { once: true })
  })
}
