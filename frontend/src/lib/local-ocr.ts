import { inspectImage, MAX_SOURCE_BYTES, prepareImageUpload } from './image-upload'

export interface OcrOptions {
  signal?: AbortSignal
  language?: 'chi_sim+eng' | 'eng'
  onProgress?: (progress: { label: string; percent: number }) => void
}
export interface OcrResult { text: string; confidence: number }
const ASSETS = '/ocr/v7'

/** 直接管理本机 worker，使模型加载期间也可以立即取消并释放资源。 */
export async function recognizePhotoText(file: Blob, options: OcrOptions = {}): Promise<OcrResult> {
  const abortError = () => new DOMException('已取消文字识别', 'AbortError')
  if (options.signal?.aborted) throw abortError()
  if (!file.size || file.size > MAX_SOURCE_BYTES) throw new Error('请选择 32 MB 以内的有效照片。')
  inspectImage(new Uint8Array(await file.arrayBuffer()))
  const image = await prepareImageUpload(new File([file], 'ocr-source'))
  if (options.signal?.aborted) throw abortError()
  const bytes = new Uint8Array(await image.arrayBuffer())
  const worker = new Worker(ASSETS + '/local-worker.js')
  const pending = new Map<string, { resolve: (data: unknown) => void; reject: (reason: unknown) => void }>()
  let sequence = 0, closed = false
  const stop = (reason: unknown) => {
    if (closed) return
    closed = true
    worker.terminate()
    for (const job of pending.values()) job.reject(reason)
    pending.clear()
  }
  const abort = () => stop(abortError())
  options.signal?.addEventListener('abort', abort, { once: true })
  if (options.signal?.aborted) abort()
  const timeout = setTimeout(() => stop(new Error('本机识别耗时较长，请裁剪文字区域后重试。')), 180000)
  worker.onerror = () => stop(new Error('本机识别组件加载失败，请检查本站 OCR 资源后重试。'))
  worker.onmessage = (event: MessageEvent<{ jobId: string; status: string; data: unknown }>) => {
    const { jobId, status, data } = event.data
    if (status === 'progress') {
      const value = data as { status: string; progress: number }
      const label = value.status.includes('recogniz') ? '正在识别文字' : value.status.includes('language') ? '正在加载中英文模型' : '正在准备本机识别'
      options.onProgress?.({ label, percent: Math.round(Math.max(0, Math.min(1, value.progress || 0)) * 100) })
      return
    }
    const job = pending.get(jobId)
    if (!job) return
    pending.delete(jobId)
    if (status === 'resolve') job.resolve(data)
    else { job.reject(new Error('照片文字识别失败，请使用清晰的票据、菜单或车票重试。')); stop(new Error('文字识别失败')) }
  }
  function send(action: string, payload: unknown): Promise<unknown> {
    if (closed) return Promise.reject(options.signal?.aborted ? abortError() : new Error('文字识别已结束，请重试。'))
    const jobId = 'local-ocr-' + sequence++
    return new Promise((resolve, reject) => {
      pending.set(jobId, { resolve, reject })
      worker.postMessage({ workerId: 'between-local', jobId, action, payload })
    })
  }
  try {
    await send('load', { options: { lstmOnly: true, corePath: location.origin + ASSETS + '/core', logging: false } })
    const langs = options.language ?? 'chi_sim+eng'
    await send('loadLanguage', { langs, options: { langPath: location.origin + ASSETS + '/lang', cachePath: 'between-ocr-v7', cacheMethod: 'write', gzip: true, lstmOnly: true } })
    await send('initialize', { langs, oem: 1, config: {} })
    await send('setParameters', { params: { preserve_interword_spaces: '1', user_defined_dpi: '300', tessedit_pageseg_mode: '3' } })
    const data = await send('recognize', { image: bytes, options: {}, output: { text: true } }) as { text: string; confidence: number }
    return { text: (data.text ?? '').trim().slice(0, 10000), confidence: Math.round(data.confidence || 0) }
  } finally {
    clearTimeout(timeout)
    options.signal?.removeEventListener('abort', abort)
    stop(new Error('本机识别已完成'))
  }
}
