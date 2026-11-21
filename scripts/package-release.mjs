import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { root, hashFile, capture, processFor } from './release-common.mjs'

// 仅打包明确允许的源码与文档，不遍历运行目录、数据库、上传、日志或实际环境文件。
const entries = ['AGENTS.md', 'README.md', '.gitignore', '.env.example', 'compose.yml',
  '启动网站.bat', '停止网站.bat', 'start-website.ps1', 'stop-website.ps1',
  'docs', 'scripts', 'deploy', 'backend/pom.xml', 'backend/mvnw', 'backend/mvnw.cmd',
  'backend/.mvn', 'backend/Dockerfile', 'backend/.dockerignore', 'backend/src',
  'frontend/Dockerfile', 'frontend/.dockerignore', 'frontend/.prettierrc.json', 'frontend/index.html',
  'frontend/package.json', 'frontend/package-lock.json', 'frontend/tsconfig.json', 'frontend/vite.config.ts',
  'frontend/playwright.config.ts', 'frontend/start-tunnel-server.mjs', 'frontend/src', 'frontend/public', 'frontend/tests',
  '.gitattributes', '.github', 'tunnel-client/README.md']
const directory = resolve(root, 'runtime/rc/package')
await mkdir(directory, { recursive: true })
const filename = 'zhijian-2026-11-21-rc2.tar.gz'
const output = resolve(directory, filename)
await capture(processFor('tar', ['-czf', output, '-C', root, ...entries]))
const listing = await capture(processFor('tar', ['-tzf', output]), 10 * 1024 * 1024)
for (const entry of listing.split(/\r?\n/).filter(Boolean)) {
  if (/(^|\/)(runtime|data|node_modules|target|dist|test-results)\//.test(entry) || /(^|\/)\.env(\.|$)/.test(entry) && entry !== '.env.example' || /\.log$/.test(entry)) {
    throw new Error('交付包出现不应包含的运行数据，已停止交付')
  }
}
await writeFile(resolve(directory, 'SHA256SUMS'), await hashFile(output) + '  ' + filename + String.fromCharCode(10))
console.log('已生成不含环境密码或运行数据的源码交付包：' + output)
