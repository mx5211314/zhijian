<#
  用户域名的启动入口：当前 MySQL 服务 + 已构建前端 + 既有域名隧道。
  只有显式传入 LocalOnly 时才只启动本机预览。
#>
param(
  [ValidateSet('auto', 'mysql', 'h2')]
  [string]$Database = 'auto',
  [switch]$SkipBuild,
  [switch]$NoBrowser,
  [switch]$LocalOnly
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$websiteUrl = if ($LocalOnly) { 'http://127.0.0.1:5173' } else { 'http://xin521.zh.kg/' }
function Open-Website {
  if ($NoBrowser) { return }
  $browserChoices = @(
    @{ Path = (Join-Path $env:ProgramFiles 'Google/Chrome/Application/chrome.exe'); Mode = '--incognito' },
    @{ Path = (Join-Path $env:LOCALAPPDATA 'Google/Chrome/Application/chrome.exe'); Mode = '--incognito' },
    @{ Path = (Join-Path $env:ProgramFiles 'Microsoft/Edge/Application/msedge.exe'); Mode = '--inprivate' }
  )
  if (${env:ProgramFiles(x86)}) {
    $browserChoices += @{ Path = (Join-Path ${env:ProgramFiles(x86)} 'Microsoft/Edge/Application/msedge.exe'); Mode = '--inprivate' }
    $browserChoices += @{ Path = (Join-Path ${env:ProgramFiles(x86)} 'Google/Chrome/Application/chrome.exe'); Mode = '--incognito' }
  }
  foreach ($browser in $browserChoices) {
    if (-not (Test-Path -LiteralPath $browser.Path)) { continue }
    try {
      # 用户只允许无痕窗口；不调用 URL 默认关联，也不回退到普通窗口。
      Start-Process -FilePath $browser.Path -ArgumentList @($browser.Mode, '--new-window', $websiteUrl) -ErrorAction Stop
      Write-Output "已请求用无痕窗口打开：$websiteUrl"
      return
    } catch { continue }
  }
  Write-Warning "未找到可用的无痕浏览器，网站仍已启动。请自行用无痕模式访问 $websiteUrl"
}
$devScript = Join-Path $root 'scripts/start-dev.ps1'
if (-not (Test-Path -LiteralPath $devScript)) {
  throw "找不到开发启动脚本：$devScript"
}

$runtimeJar = Join-Path $root 'runtime\zhijian-api-dev.jar'
$viteScript = Join-Path $root 'frontend\node_modules\vite\bin\vite.js'
$apiListener = Get-NetTCPConnection -LocalPort 18082 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
$webListener = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
$localReady = $false
if ($apiListener -and $webListener) {
  $apiProcess = Get-CimInstance Win32_Process -Filter "ProcessId = $($apiListener.OwningProcess)" -ErrorAction SilentlyContinue
  $webProcess = Get-CimInstance Win32_Process -Filter "ProcessId = $($webListener.OwningProcess)" -ErrorAction SilentlyContinue
  # 只有两个端口都由本项目进程占用且健康时才复用，避免认错其他本地服务。
  if ($apiProcess.CommandLine -like "*$runtimeJar*" -and $webProcess.CommandLine -like "*$viteScript*") {
    try {
      $api = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:18082/api/auth/config' -TimeoutSec 2
      $web = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5173' -TimeoutSec 2
      if ($api.StatusCode -eq 200 -and $web.StatusCode -eq 200) {
        Write-Output '之间已在运行：http://127.0.0.1:5173'
        $localReady = $true
      }
    } catch {}
  }
}

if (-not $localReady) {
  if ($SkipBuild) {
    & $devScript -Database $Database -SkipBuild
  } else {
    & $devScript -Database $Database
  }
}
if (-not $LocalOnly) {
  & (Join-Path $root 'scripts/start-tunnel.ps1') -SkipBuild:$SkipBuild
}
Open-Website
