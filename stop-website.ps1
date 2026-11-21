<#
  统一停止本项目的域名入口、隧道与当前 MySQL 本地服务。
  只按完整可执行文件或脚本路径核对归属，不停止其他项目的同名进程。
#>
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Split-Path -Parent $MyInvocation.MyCommand.Path))
& (Join-Path $root 'scripts/stop-tunnel.ps1')
& (Join-Path $root 'scripts/stop-dev.ps1')
Write-Output '本项目网站已停止。'
