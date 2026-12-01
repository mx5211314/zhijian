import { isAxiosError } from 'axios'

export function accessLost(cause: unknown) {
  return isAxiosError(cause) && [401, 403, 404].includes(cause.response?.status ?? 0)
}

export function mergePage<T extends { id: string | number }>(previous: T[], incoming: T[]) {
  return [...new Map([...previous, ...incoming].map((item) => [item.id, item])).values()]
}

/** 让主列表先绘制，再发起非必要请求；后台标签也有有界等待。 */
export function afterListPaint(signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    let frame: number | undefined
    let timer: ReturnType<typeof setTimeout>
    const done = () => {
      clearTimeout(timer)
      if (frame !== undefined && typeof window !== 'undefined') window.cancelAnimationFrame(frame)
      signal?.removeEventListener('abort', done)
      resolve()
    }
    timer = setTimeout(done, 80)
    if (typeof window !== 'undefined' && window.requestAnimationFrame)
      frame = window.requestAnimationFrame(() => { frame = window.requestAnimationFrame(done) })
    signal?.addEventListener('abort', done, { once: true })
    if (signal?.aborted) done()
  })
}
