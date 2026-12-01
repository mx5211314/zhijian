$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$statePath = Join-Path $root 'runtime/dev-processes.json'
$runtimeJar = Join-Path $root 'runtime/zhijian-api-dev.jar'
$vite = Join-Path $root 'frontend/node_modules/vite/bin/vite.js'
. (Join-Path $PSScriptRoot 'Startup-Process.ps1')

function Get-ProjectDevProcesses {
    param([string]$Root, [object[]]$Records = @())
    $expected = @{
        backend = @{ Marker = Join-Path $Root 'runtime/zhijian-api-dev.jar'; ExecutableName = 'java.exe' }
        frontend = @{ Marker = Join-Path $Root 'frontend/node_modules/vite/bin/vite.js'; ExecutableName = 'node.exe' }
    }
    $found = @()
    foreach ($signature in @(
        @{ Role = 'backend'; ExecutableName = $expected.backend.ExecutableName; Marker = $expected.backend.Marker },
        @{ Role = 'frontend'; ExecutableName = $expected.frontend.ExecutableName; Marker = $expected.frontend.Marker }
    )) {
        $argument = '(?:^|\s)(?:"' + [regex]::Escape($signature.Marker) + '"|' + [regex]::Escape($signature.Marker) + ')(?:\s|$)'
        $running = @(Get-StartupProcess -Name $signature.ExecutableName | Where-Object {
            $_.ExecutablePath -and [IO.Path]::GetFileName($_.ExecutablePath) -ieq $signature.ExecutableName -and $_.CommandLine -and $_.CommandLine -imatch $argument
        })
        foreach ($process in $running) {
            if (@($found | Where-Object { [int]$_.ProcessId -eq [int]$process.ProcessId }).Count -eq 0) {
                $found += @{ ProcessId = [int]$process.ProcessId; Executable = [IO.Path]::GetFullPath($process.ExecutablePath); Marker = $signature.Marker; Role = $signature.Role }
            }
        }
    }
    foreach ($record in @($Records)) {
        if (-not $record.ProcessId -or -not $record.Marker -or -not $record.Role -or -not $record.Executable) { continue }
        if (-not $expected.ContainsKey([string]$record.Role)) { continue }
        $signature = $expected[[string]$record.Role]
        $expectedMarker = [IO.Path]::GetFullPath($signature.Marker)
        if (-not [IO.Path]::GetFullPath([string]$record.Marker).Equals($expectedMarker, [StringComparison]::OrdinalIgnoreCase)) { continue }
        $process = Get-StartupProcess -ProcessId ([int]$record.ProcessId)
        if (-not $process -or -not $process.ExecutablePath -or -not $process.CommandLine) { continue }
        $argument = '(?:^|\s)(?:"' + [regex]::Escape($expectedMarker) + '"|' + [regex]::Escape($expectedMarker) + ')(?:\s|$)'
        if ([IO.Path]::GetFileName($process.ExecutablePath) -ine $signature.ExecutableName -or -not [IO.Path]::GetFullPath($process.ExecutablePath).Equals([IO.Path]::GetFullPath([string]$record.Executable), [StringComparison]::OrdinalIgnoreCase) -or $process.CommandLine -notmatch $argument) {
            Write-Warning "跳过不能确认属于本项目的进程 $($record.ProcessId)。"
            continue
        }
        if (@($found | Where-Object { [int]$_.ProcessId -eq [int]$process.ProcessId }).Count -eq 0) {
            $found += @{ ProcessId = [int]$process.ProcessId; Executable = [IO.Path]::GetFullPath($process.ExecutablePath); Marker = $expectedMarker; Role = [string]$record.Role }
        }
    }
    return $found
}

$records = @()
if (Test-Path -LiteralPath $statePath) {
    try { $records = @(Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json) }
    catch { Write-Warning '开发服务记录损坏；将按项目启动参数恢复记录。' }
}
$processes = @(Get-ProjectDevProcesses -Root $root -Records $records)
foreach ($process in $processes) {
    $running = Get-Process -Id $process.ProcessId -ErrorAction SilentlyContinue
    if (-not $running -or $running.HasExited) { continue }
    # 保留原进程句柄等待退出，避免再次按 PID 查询时误判残留对象或复用的 PID。
    Stop-Process -InputObject $running -ErrorAction Stop
    if (-not $running.WaitForExit(15000)) { throw "本项目进程 $($process.ProcessId) 尚未退出，请稍后重试。" }
    Write-Output "已停止 $($process.Role) 进程 $($process.ProcessId)。"
}
if (Test-Path -LiteralPath $statePath) { Remove-Item -LiteralPath $statePath -Force }
if (-not $processes.Count) { Write-Output '没有本项目运行中的前端或后端服务。' }
