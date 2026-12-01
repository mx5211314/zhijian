import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { validateRelease, withPublicationLock } from '../frontend-release.mjs'

const template = await readFile(new URL('../../frontend/pwa-worker.js', import.meta.url), 'utf8')
async function worker({ active = null, offline = false } = {}) {
  const handlers = new Map(), stores = new Map(), fetched = [], messages = []
  const path = value => new URL(typeof value === 'string' ? value : value.url, 'https://test.local').pathname
  const caches = {
    keys: async () => [...stores.keys()],
    open: async name => {
      if (!stores.has(name)) stores.set(name, new Map())
      const store = stores.get(name)
      return {
        match: async key => store.get(path(key))?.clone(),
        put: async (key, response) => { store.set(path(key), response) },
        add: async key => { fetched.push(path(key)); store.set(path(key), new Response('module', { headers: { 'Content-Type': 'text/javascript' } })) },
        addAll: async keys => { for (const key of keys) { fetched.push(path(key)); store.set(path(key), new Response('shell')) } },
      }
    },
  }
  let skipped = 0
  const source = template.replace('__VERSION__', 'new')
    .replace('__PRECACHE__', JSON.stringify(['/index.html', '/assets/index-12345678.js']))
    .replace('__OFFLINE__', JSON.stringify(['/assets/OfflineWritingView-12345678.js']))
    .replace('__ASSETS__', JSON.stringify(['/assets/index-12345678.js', '/assets/CircleAlbum-12345678.js', '/assets/OfflineWritingView-12345678.js']))
  runInNewContext(source, {
    Request: class { constructor(url) { this.url = new URL(url, 'https://test.local').href } }, Response, URL, caches,
    fetch: async request => { if (offline) throw new Error('offline'); fetched.push(path(request)); return new Response('module', { headers: { 'Content-Type': 'text/javascript' } }) },
    self: { registration: { active }, location: { origin: 'https://test.local' }, clients: { claim: async () => {} },
      skipWaiting: async () => { skipped++ }, addEventListener: (name, fn) => handlers.set(name, fn) },
  })
  const dispatch = async (name, event = {}) => {
    let pending, response
    handlers.get(name)({ ...event, waitUntil: promise => { pending = promise }, respondWith: promise => { response = promise } })
    await pending; return response
  }
  return { caches, fetched, messages, skipped: () => skipped, dispatch,
    fetch: (url, options = {}) => dispatch('fetch', { request: { url: new URL(url, 'https://test.local').href, method: 'GET', mode: 'cors', headers: new Headers(), ...options } }),
    message: type => dispatch('message', { data: { type }, ports: [{ postMessage: message => messages.push(message) }] }),
  }
}

test('首次安装只缓存外壳，离线写作按消息准备，升级等待确认', async () => {
  const sw = await worker({ active: {} })
  await sw.dispatch('install')
  assert.deepEqual(sw.fetched, ['/index.html', '/assets/index-12345678.js'])
  assert.equal(sw.skipped(), 0)
  await sw.message('PREPARE_OFFLINE')
  assert.equal(sw.messages[0].type, 'OFFLINE_READY')
  assert.ok(sw.fetched.includes('/assets/OfflineWritingView-12345678.js'))
  assert.ok(!sw.fetched.some(name => name.includes('CircleAlbum')))
  await sw.message('ACTIVATE_UPDATE'); assert.equal(sw.skipped(), 1)
})
test('按需缓存模块，私密 API、附件、写入与第三方请求从不拦截', async () => {
  const sw = await worker()
  await sw.fetch('/assets/CircleAlbum-12345678.js')
  await sw.fetch('/assets/CircleAlbum-12345678.js')
  assert.equal(sw.fetched.length, 1)
  for (const url of ['/api', '/api/posts', '/api/media/1', '/photos/a.jpg', 'https://other.local/assets/index-12345678.js'])
    assert.equal(await sw.fetch(url), undefined)
  assert.equal(await sw.fetch('/assets/index-12345678.js', { method: 'POST' }), undefined)
})
test('新版接管后离线仍可读取旧标签页缓存，且不读取其他缓存命名空间', async () => {
  const sw = await worker({ offline: true })
  const old = await sw.caches.open('between-shell-old')
  await old.put('/assets/OldPage-abcdefgh.js', new Response('old module'))
  assert.equal(await (await sw.fetch('/assets/OldPage-abcdefgh.js')).text(), 'old module')
  const privateCache = await sw.caches.open('private-other')
  await privateCache.put('/assets/SecretPage-abcdefgh.js', new Response('private'))
  await assert.rejects(sw.fetch('/assets/SecretPage-abcdefgh.js'), /offline/)
})
test('发布校验覆盖懒加载依赖；并行发布串行且失败后释放锁', async () => {
  const root = await mkdtemp(join(tmpdir(), 'between-route-release-'))
  try {
    await mkdir(join(root, '.vite')); await mkdir(join(root, 'assets'))
    await writeFile(join(root, 'assets/app.js'), 'app')
    const manifest = { app: { file: 'assets/app.js', dynamicImports: ['lazy'] }, lazy: { file: 'assets/lazy.js' } }
    await writeFile(join(root, '.vite/manifest.json'), JSON.stringify(manifest))
    await assert.rejects(validateRelease(root))
    await writeFile(join(root, 'assets/lazy.js'), 'lazy'); await validateRelease(root)
    const order = []
    await Promise.all([1, 2].map(id => withPublicationLock(join(root, 'live'), async () => {
      order.push('start' + id); await new Promise(resolve => setTimeout(resolve, 50)); order.push('end' + id)
    })))
    assert.ok(order.join(',') === 'start1,end1,start2,end2' || order.join(',') === 'start2,end2,start1,end1')
    await assert.rejects(withPublicationLock(join(root, 'live'), () => { throw new Error('failed') }), /failed/)
    await withPublicationLock(join(root, 'live'), async () => {})
  } finally { await rm(root, { recursive: true, force: true }) }
})
