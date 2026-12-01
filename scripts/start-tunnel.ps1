param([switch]$SkipBuild, [switch]$Rebuild)
$ErrorActionPreference = 'Stop'
$startupTimer = [Diagnostics.Stopwatch]::StartNew()
if ($SkipBuild -and $Rebuild) { throw 'Rebuild 和 SkipBuild 不能同时使用。' }
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$runtime = Join-Path $root 'runtime'
$statePath = Join-Path $runtime 'tunnel-processes.json'
$frontScript = Join-Path $root 'frontend/start-tunnel-server.mjs'
$frpc = Join-Path $root 'tunnel-client/frpc.exe'
$config = Join-Path $root 'tunnel-client/frpc.toml'
$node = (Get-Command node.exe -ErrorAction Stop).Source
. (Join-Path $PSScriptRoot 'Startup-Network.ps1')
. (Join-Path $PSScriptRoot 'Startup-Process.ps1')

# 复用用户现有域名和隧道配置，不重新创建远端资源或把凭据传到命令行。
if (-not (Test-Path -LiteralPath $frpc) -or -not (Test-Path -LiteralPath $config)) {
  throw '缺少本机 tunnel-client/frpc.exe 或 frpc.toml，无法启动既有域名隧道。'
}
$configText = [IO.File]::ReadAllText($config)
if (-not $configText.Contains('xin521.zh.kg') -or $configText -notmatch 'localPort\s*=\s*3000') {
  throw '现有隧道未指向 xin521.zh.kg / 本机 3000，请核对本机配置，未作远端修改。'
}
$api = Invoke-RestMethod -Uri 'http://127.0.0.1:18082/api/auth/config' -TimeoutSec 5
if ($api.demo -ne $false) { throw '域名入口不能公开 demo 自动登录环境，请使用 MySQL 模式。' }
$buildArgs = @((Join-Path $PSScriptRoot 'build-startup.mjs'), 'frontend')
if ($SkipBuild) { $buildArgs += '--skip-build' }
if ($Rebuild) { $buildArgs += '--rebuild' }
& $node @buildArgs
if ($LASTEXITCODE -ne 0) { throw '前端构建失败，域名服务未启动。' }

New-Item -ItemType Directory -Path $runtime -Force | Out-Null
$processes = @()
try {
  $listener = Get-StartupPortListener -Port 3000 | Select-Object -First 1
  $front = if ($listener) { Get-StartupProcess -ProcessId $listener.OwningProcess } else { $null }
  $frontArgument = '(?:^|\s)(?:"' + [regex]::Escape($frontScript) + '"|' + [regex]::Escape($frontScript) + ')(?=\s|$)'
  if ($listener -and (-not $front -or $front.ExecutablePath -ine $node -or -not $front.CommandLine -or $front.CommandLine -inotmatch $frontArgument)) {
    throw '3000 端口被其他服务占用，未停止或覆盖该服务。'
  }
  if (-not $front) {
    $front = Start-Process -FilePath $node -ArgumentList @(('"' + $frontScript + '"')) -WorkingDirectory (Join-Path $root 'frontend') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runtime 'tunnel-frontend.log') -RedirectStandardError (Join-Path $runtime 'tunnel-frontend.error.log')
    $frontId = $front.Id
  } else { $frontId = $front.ProcessId }
  $processes += @{ ProcessId = $frontId; Executable = $node; Marker = $frontScript; Role = 'tunnel-frontend' }
  $localReady = $false
  for ($i = 0; $i -lt 15; $i++) {
    try {
      $response = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3000/api/health/ready' -TimeoutSec 2
      if ($response.StatusCode -eq 200) { $localReady = $true; break }
    } catch {}
    Start-Sleep -Milliseconds 500
  }
  if (-not $localReady) { throw '域名前端入口未就绪，请检查 runtime/tunnel-frontend.error.log。' }

  $configArgument = '(?:^|\s)-c\s+(?:"' + [regex]::Escape($config) + '"|' + [regex]::Escape($config) + ')(?=\s|$)'
  $tunnels = @(Get-StartupProcess -Name 'frpc.exe' | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.Equals($frpc, [StringComparison]::OrdinalIgnoreCase) })
  if ($tunnels.Count -gt 1) { throw '发现多个本项目 frpc 进程，请先双击停止网站后重试。' }
  if ($tunnels.Count -eq 1 -and $tunnels[0].CommandLine -inotmatch $configArgument) { throw '本项目 frpc 正在使用其他配置，已保留该进程；请检查后再启动。' }
  if ($tunnels.Count -eq 1) {
    $tunnelId = $tunnels[0].ProcessId
  } else {
    $tunnel = Start-Process -FilePath $frpc -ArgumentList @('-c', ('"' + $config + '"')) -WorkingDirectory (Join-Path $root 'tunnel-client') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runtime 'frpc.log') -RedirectStandardError (Join-Path $runtime 'frpc.error.log')
    $tunnelId = $tunnel.Id
  }
  $processes += @{ ProcessId = $tunnelId; Executable = $frpc; Marker = $config; Role = 'frpc' }
  $processes | ConvertTo-Json | Set-Content -LiteralPath $statePath -Encoding UTF8

  $domainReady = $false
  Write-Output '检查既有隧道与域名连通性…'
  for ($i = 0; $i -lt 20; $i++) {
    if (-not (Get-Process -Id $tunnelId -ErrorAction SilentlyContinue)) { break }
    try {
      $response = Invoke-WebRequest -UseBasicParsing -Uri 'http://xin521.zh.kg/api/health/ready' -TimeoutSec 3 -Headers @{ 'Cache-Control' = 'no-cache' }
      $health = $response.Content | ConvertFrom-Json
      if ($response.StatusCode -eq 200 -and $health.status -eq 'UP') { $domainReady = $true; break }
    } catch {}
    Start-Sleep -Milliseconds 1000
  }
  if (-not $domainReady) { throw '本地服务已就绪，但 xin521.zh.kg 尚未连通。请检查 runtime/frpc.log 和 frpc.error.log；隧道进程已保留以便重连。' }
  Write-Output '域名已连通：http://xin521.zh.kg/（3000 -> 18082，当前 MySQL 版本）'
  Write-Output ('域名入口检查完成，耗时 {0:N1} 秒。' -f $startupTimer.Elapsed.TotalSeconds)
} finally {
  if ($processes.Count) { $processes | ConvertTo-Json | Set-Content -LiteralPath $statePath -Encoding UTF8 }
}
