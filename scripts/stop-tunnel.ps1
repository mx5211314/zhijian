$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$frontScript = Join-Path $root 'frontend/start-tunnel-server.mjs'
$frpc = Join-Path $root 'tunnel-client/frpc.exe'
. (Join-Path $PSScriptRoot 'Startup-Process.ps1')
$config = Join-Path $root 'tunnel-client/frpc.toml'
$frontArgument = '(?:^|\s)(?:"' + [regex]::Escape($frontScript) + '"|' + [regex]::Escape($frontScript) + ')(?=\s|$)'
$configArgument = '(?:^|\s)-c\s+(?:"' + [regex]::Escape($config) + '"|' + [regex]::Escape($config) + ')(?=\s|$)'
# 只按本项目的完整脚本路径或可执行文件路径识别，不凭同名程序清理其他项目。
$processes = @(Get-StartupProcess -Name @('node.exe', 'frpc.exe') | Where-Object {
  ($_.Name -eq 'node.exe' -and $_.CommandLine -and $_.CommandLine -imatch $frontArgument) -or
  ($_.Name -eq 'frpc.exe' -and $_.ExecutablePath -and $_.ExecutablePath.Equals($frpc, [StringComparison]::OrdinalIgnoreCase) -and $_.CommandLine -imatch $configArgument)
})
foreach ($process in $processes) {
  $running = Get-Process -Id $process.ProcessId -ErrorAction SilentlyContinue
  if (-not $running -or $running.HasExited) { continue }
  Stop-Process -InputObject $running -ErrorAction Stop
  if (-not $running.WaitForExit(15000)) { throw "本项目进程 $($process.ProcessId) 尚未退出，请稍后重试。" }
  Write-Output "已停止本项目域名入口进程 $($process.ProcessId)。"
}
$statePath = Join-Path $root 'runtime/tunnel-processes.json'
if (Test-Path -LiteralPath $statePath) { Remove-Item -LiteralPath $statePath }
