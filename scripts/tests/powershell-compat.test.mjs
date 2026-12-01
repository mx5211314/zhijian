import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const root = fileURLToPath(new URL('../../', import.meta.url))

async function scripts(directory) {
  const paths = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name)
    if (entry.isDirectory()) paths.push(...(await scripts(path)))
    else if (entry.isFile() && entry.name.endsWith('.ps1')) paths.push(path)
  }
  return paths
}

const paths = [
  resolve(root, 'start-website.ps1'),
  resolve(root, 'stop-website.ps1'),
  ...(await scripts(resolve(root, 'scripts'))),
]

test('含中文的 PowerShell 脚本保留 UTF-8 BOM，兼容双击启动入口', async () => {
  for (const path of paths) {
    const bytes = await readFile(path)
    if (bytes.subarray(3).some((byte) => byte > 127))
      assert.equal(bytes.subarray(0, 3).toString('hex'), 'efbbbf', path)
  }
})

test('Windows 自带 PowerShell 5.1 能解析启动、停止及配置导入脚本', {
  skip: process.platform !== 'win32',
}, () => {
  // 必须调用与 .bat 相同的解析器，PowerShell 7 不会暴露此编码问题。
  const powershell = resolve(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe')
  const program = [
    '$paths = ConvertFrom-Json $env:BETWEEN_PS_COMPAT_PATHS;',
    '$failed = 0;',
    'foreach ($path in $paths) {',
    '$tokens = $null; $errors = $null;',
    '[void][System.Management.Automation.Language.Parser]::ParseFile($path, [ref]$tokens, [ref]$errors);',
    'foreach ($problem in $errors) { $failed++; Write-Output ($path + ":" + $problem.Extent.StartLineNumber + " " + $problem.ErrorId) }',
    '}; if ($failed) { exit 1 }',
  ].join(' ')
  const result = spawnSync(powershell, ['-NoProfile', '-NonInteractive', '-Command', program], {
    cwd: root,
    env: { ...process.env, BETWEEN_PS_COMPAT_PATHS: JSON.stringify(paths) },
    windowsHide: true,
    encoding: 'utf8',
    timeout: 30000,
  })
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stdout + result.stderr)
})

test('PowerShell 5.1 不依赖 WMI 即可读取真实进程及完整参数', {
  skip: process.platform !== 'win32',
}, () => {
  const powershell = resolve(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe')
  const program = [
    "$ErrorActionPreference = 'Stop';",
    "function Get-CimInstance { throw 'WMI must not be used' };",
    "function Get-WmiObject { throw 'WMI must not be used' };",
    ". (Join-Path $env:BETWEEN_PS_TEST_ROOT 'scripts/Startup-Process.ps1');",
    "$record = Get-StartupProcess -ProcessId $PID;",
    "if ($record.ProcessId -ne $PID -or $record.Name -ine 'powershell.exe') { throw 'Wrong process identity' };",
    "if (-not [IO.Path]::IsPathRooted($record.ExecutablePath) -or $record.CommandLine -notmatch 'EncodedCommand') { throw 'Missing process details' };",
    "$named = @(Get-StartupProcess -Name 'powershell.exe' | Where-Object ProcessId -eq $PID);",
    "if ($named.Count -ne 1) { throw 'Name query did not find current process' };",
    "if (@(Get-StartupProcess -ProcessId 2147483647).Count) { throw 'Missing process was reported as running' };",
  ].join(' ')
  const result = spawnSync(powershell, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(program, 'utf16le').toString('base64')], {
    cwd: root,
    env: { ...process.env, BETWEEN_PS_TEST_ROOT: root },
    windowsHide: true,
    encoding: 'utf8',
    timeout: 30000,
  })
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stdout + result.stderr)
})
