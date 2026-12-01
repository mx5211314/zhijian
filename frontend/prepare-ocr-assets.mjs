import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const frontend = dirname(fileURLToPath(import.meta.url))
const modules = resolve(frontend, 'node_modules')
const output = resolve(frontend, 'public/ocr/v7')
await mkdir(resolve(output, 'core'), { recursive: true })
await mkdir(resolve(output, 'lang'), { recursive: true })
await copyFile(resolve(modules, 'tesseract.js/dist/worker.min.js'), resolve(output, 'worker.min.js'))
// 主动禁止 worker 联网到第三方，即便依赖将来改变默认地址也不能发送内容。
const wrapper = [
  "const localFetch = self.fetch.bind(self);",
  "self.fetch = (input, init) => { const url = new URL(typeof input === 'string' ? input : input.url || input.toString(), self.location.href); if (url.origin !== self.location.origin) return Promise.reject(new Error('仅允许本站识别资源')); return localFetch(input, init); };",
  "const localImport = self.importScripts.bind(self);",
  "self.importScripts = (...urls) => { if (urls.some(value => new URL(value, self.location.href).origin !== self.location.origin)) throw new Error('仅允许本站识别程序'); return localImport(...urls); };",
  "importScripts('./worker.min.js');",
].join(String.fromCharCode(10))
await writeFile(resolve(output, 'local-worker.js'), wrapper + String.fromCharCode(10))
for (const name of await readdir(resolve(modules, 'tesseract.js-core'))) {
  if (name.endsWith('.wasm.js') || name.endsWith('.wasm'))
    await copyFile(resolve(modules, 'tesseract.js-core', name), resolve(output, 'core', name))
}
for (const language of ['chi_sim', 'eng']) {
  await copyFile(resolve(modules, '@tesseract.js-data', language, '4.0.0_best_int', language + '.traineddata.gz'), resolve(output, 'lang', language + '.traineddata.gz'))
}
const license = await readFile(resolve(modules, 'tesseract.js/LICENSE.md'), 'utf8').catch(() => readFile(resolve(modules, 'tesseract.js/LICENSE'), 'utf8'))
await writeFile(resolve(output, 'LICENSE.txt'), license)
await copyFile(resolve(modules, 'tesseract.js-core/LICENSE'), resolve(output, 'CORE-LICENSE.txt'))
console.log('本站 OCR 程序、WASM、中英文模型已准备完成。')
