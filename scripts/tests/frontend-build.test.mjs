import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
test('线上构建不清空旧资源，完整校验后入口最后发布',async()=>{
 const code=await readFile(new URL('../build-frontend.mjs',import.meta.url),'utf8')
 assert.match(code,/runtime\/frontend-builds/);assert.doesNotMatch(code,/rm\(|Remove-Item|emptyOutDir/)
 assert.ok(code.search(/for\s*\(const file of built\.filter/)<code.search(/await publish\(resolve\(staged, ["']index\.html["']\)\)/))
 assert.match(code,/rename\(temp,\s*dest\)/)
})
test('所有业务挂载前检查 CSS，Logo 原生尺寸明确且退出页独立',async()=>{
 const main=await readFile(new URL('../../frontend/src/main.ts',import.meta.url),'utf8')
 assert.match(main,/Promise\.all\(\[router\.isReady\(\), waitForAppStyles\(\)\]\)/)
 const app=await readFile(new URL('../../frontend/src/App.vue',import.meta.url),'utf8')
 assert.match(app,/SignedOutScreen v-else-if="!auth\.user \|\| auth\.contentHidden"/)
 const logo=await readFile(new URL('../../frontend/public/brand-mark.svg',import.meta.url),'utf8')
 assert.match(logo,/width="48" height="48" viewBox="0 0 48 48"/)
 const component=await readFile(new URL('../../frontend/src/components/BrandMark.vue',import.meta.url),'utf8')
 assert.match(component,/:width="size"/);assert.match(component,/:height="size"/)
})
