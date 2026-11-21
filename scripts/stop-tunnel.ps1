$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$frontScript = Join-Path $root 'frontend/start-tunnel-server.mjs'
$frpc = Join-Path $root 'tunnel-client/frpc.exe'
# 只按本项目的完整脚本路径或可执行文件路径识别，不凭同名程序清理其他项目。
$processes = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
  ($_.Name -eq 'node.exe' -and $_.CommandLine -and $_.CommandLine.Contains($frontScript)) -or
  ($_.Name -eq 'frpc.exe' -and $_.ExecutablePath -and $_.ExecutablePath.Equals($frpc, [StringComparison]::OrdinalIgnoreCase))
})
foreach ($process in $processes) {
  Stop-Process -Id $process.ProcessId -ErrorAction Stop
  Write-Output "已停止本项目域名入口进程 $($process.ProcessId)。"
}
$statePath = Join-Path $root 'runtime/tunnel-processes.json'
if (Test-Path -LiteralPath $statePath) { Remove-Item -LiteralPath $statePath }
