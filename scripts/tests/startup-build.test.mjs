import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, resolve, sep } from 'node:path'
import { ensureBuild } from '../build-startup.mjs'

async function fixture(t, kind = 'backend') {
  const prefix = resolve(tmpdir(), 'between-startup-')
  const root = await mkdtemp(prefix)
  t.after(async () => {
    assert.ok(resolve(root).startsWith(prefix) && !resolve(root).slice(prefix.length).includes(sep))
    await rm(root, { recursive: true, force: true })
  })
  const put = async (name, content) => {
    const path = resolve(root, name)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, content)
  }
  await put(kind + '/src/example.txt', '源码')
  if (kind === 'backend') await put('backend/pom.xml', '<project/>')
  else {
    await put('frontend/package-lock.json', '{}')
    await put('scripts/build-frontend.mjs', '// 构建入口')
  }
  const output = kind === 'backend' ? 'backend/target/zhijian-api.jar' : 'frontend/dist/index.html'
  let builds = 0
  const build = async () => { builds++; await put(output, '产物 ' + builds) }
  const run = (options = {}) => ensureBuild({ root, kind, build, log() {}, ...options })
  return { root, put, output, run, builds: () => builds }
}

test('相同源码与产物复用；源码新增、删除和迁移重命名都触发重建', async (t) => {
  const f = await fixture(t)
  await f.run()
  assert.equal((await f.run()).built, false)
  await f.put('backend/src/V44__index.sql', 'CREATE INDEX example;')
  await f.run()
  await rename(resolve(f.root, 'backend/src/V44__index.sql'), resolve(f.root, 'backend/src/V45__index.sql'))
  await f.run()
  await rm(resolve(f.root, 'backend/src/V45__index.sql'))
  await f.run()
  assert.equal(f.builds(), 4)
})

test('产物损坏、丢失或显式重建不会命中缓存', async (t) => {
  const f = await fixture(t)
  await f.run()
  await f.put(f.output, '坏文件')
  await f.run()
  await rm(resolve(f.root, f.output))
  await f.run()
  await f.run({ rebuild: true })
  assert.equal(f.builds(), 4)
  await assert.rejects(f.run({ rebuild: true, skipBuild: true }), /不能同时使用/)
})

test('构建失败或构建期间源码发生变化时不更新成功缓存', async (t) => {
  const f = await fixture(t)
  await f.run()
  const cache = resolve(f.root, 'runtime/startup-builds/backend.json')
  const before = await readFile(cache, 'utf8')
  await f.put('backend/src/example.txt', '新代码')
  await assert.rejects(f.run({ build: async () => { throw new Error('编译失败') } }), /编译失败/)
  assert.equal(await readFile(cache, 'utf8'), before)
  await assert.rejects(f.run({ build: async () => { await f.put('backend/src/example.txt', '编译中又修改') } }), /构建期间发生变化/)
  assert.equal(await readFile(cache, 'utf8'), before)
})

test('前端缓存忽略 tsbuildinfo，但校验资源完整性和配置内容', async (t) => {
  const f = await fixture(t, 'frontend')
  await f.put('frontend/dist/assets/app.js', '代码')
  await f.run()
  await f.put('frontend/tsconfig.tsbuildinfo', '编译缓存')
  assert.equal((await f.run()).built, false)
  await rm(resolve(f.root, 'frontend/dist/assets/app.js'))
  await f.run()
  await f.put('frontend/vite.config.ts', '新配置')
  await f.run()
  assert.equal(f.builds(), 3)
})
