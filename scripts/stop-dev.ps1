$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$statePath = Join-Path $root 'runtime/dev-processes.json'
if (-not (Test-Path -LiteralPath $statePath)) { Write-Output '没有本脚本启动的服务记录。'; return }
$records = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
$remaining = @()
foreach ($record in $records) {
    $process = Get-CimInstance Win32_Process -Filter "ProcessId = $($record.ProcessId)" -ErrorAction SilentlyContinue
    if (-not $process) { continue }
    $marker = [IO.Path]::GetFullPath([string]$record.Marker)
    # 同时核对归属目录、可执行文件和命令行，避免 PID 被其他进程复用时误停。
    if (-not $marker.StartsWith($root + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) -or $process.ExecutablePath -ne $record.Executable -or -not $process.CommandLine -or -not $process.CommandLine.Contains([string]$record.Marker)) {
        Write-Warning "跳过不能确认属于本项目的进程 $($record.ProcessId)。"
        $remaining += $record
        continue
    }
    Stop-Process -Id $record.ProcessId -ErrorAction Stop
    Write-Output "已停止 $($record.Role) 进程 $($record.ProcessId)。"
}
if ($remaining.Count) { $remaining | ConvertTo-Json | Set-Content -LiteralPath $statePath -Encoding UTF8 }
else { Remove-Item -LiteralPath $statePath }
