param([switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$runtime = Join-Path $root 'runtime'
$statePath = Join-Path $runtime 'tunnel-processes.json'
$frontScript = Join-Path $root 'frontend/start-tunnel-server.mjs'
$frpc = Join-Path $root 'tunnel-client/frpc.exe'
$config = Join-Path $root 'tunnel-client/frpc.toml'
$node = (Get-Command node.exe -ErrorAction Stop).Source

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
if (-not $SkipBuild -or -not (Test-Path -LiteralPath (Join-Path $root 'frontend/dist/index.html'))) {
  Push-Location (Join-Path $root 'frontend')
  try {
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw '前端构建失败，域名服务未启动。' }
  } finally { Pop-Location }
}

New-Item -ItemType Directory -Path $runtime -Force | Out-Null
$processes = @()
try {
  $listener = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  $front = if ($listener) { Get-CimInstance Win32_Process -Filter "ProcessId = $($listener.OwningProcess)" -ErrorAction SilentlyContinue } else { $null }
  if ($front -and ($front.ExecutablePath -ne $node -or -not $front.CommandLine -or -not $front.CommandLine.Contains($frontScript))) {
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

  $tunnels = @(Get-CimInstance Win32_Process -Filter "Name = 'frpc.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.Equals($frpc, [StringComparison]::OrdinalIgnoreCase) })
  if ($tunnels.Count -gt 1) { throw '发现多个本项目 frpc 进程，请先双击停止网站后重试。' }
  if ($tunnels.Count -eq 1) {
    $tunnelId = $tunnels[0].ProcessId
  } else {
    $tunnel = Start-Process -FilePath $frpc -ArgumentList @('-c', ('"' + $config + '"')) -WorkingDirectory (Join-Path $root 'tunnel-client') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runtime 'frpc.log') -RedirectStandardError (Join-Path $runtime 'frpc.error.log')
    $tunnelId = $tunnel.Id
  }
  $processes += @{ ProcessId = $tunnelId; Executable = $frpc; Marker = $config; Role = 'frpc' }
  $processes | ConvertTo-Json | Set-Content -LiteralPath $statePath -Encoding UTF8

  $domainReady = $false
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
} finally {
  if ($processes.Count) { $processes | ConvertTo-Json | Set-Content -LiteralPath $statePath -Encoding UTF8 }
}
