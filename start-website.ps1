<#
  用户域名的启动入口：当前 MySQL 服务 + 已构建前端 + 既有域名隧道。
  只有显式传入 LocalOnly 时才只启动本机预览。
#>
param(
  [ValidateSet('auto', 'mysql', 'h2')]
  [string]$Database = 'auto',
  [switch]$SkipBuild,
  [switch]$Rebuild,
  [switch]$NoBrowser,
  [switch]$LocalOnly
)

$ErrorActionPreference = 'Stop'
$startupTimer = [Diagnostics.Stopwatch]::StartNew()
if ($SkipBuild -and $Rebuild) { throw 'Rebuild 和 SkipBuild 不能同时使用。' }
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

# 统一由开发脚本识别并恢复每个服务，重复启动时也修复进程记录。
& $devScript -Database $Database -SkipBuild:$SkipBuild -Rebuild:$Rebuild
if (-not $LocalOnly) {
  & (Join-Path $root 'scripts/start-tunnel.ps1') -SkipBuild:$SkipBuild -Rebuild:$Rebuild
}
Write-Output ('网站启动完成，总耗时 {0:N1} 秒。' -f $startupTimer.Elapsed.TotalSeconds)
Open-Website
