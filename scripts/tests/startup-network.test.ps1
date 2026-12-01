$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
. (Join-Path $root 'scripts/Startup-Network.ps1')
function netstat.exe {
    param($Mode)
    $global:LASTEXITCODE = 0
    @(
        '  TCP    127.0.0.1:18082    0.0.0.0:0    LISTENING    12',
        '  TCP    [::]:18082        [::]:0       LISTENING    12',
        '  TCP    127.0.0.1:18082    127.0.0.1:99    ESTABLISHED    42',
        '  UDP    127.0.0.1:18082    *:*    99',
        '  TCP    127.0.0.1:5173    0.0.0.0:0    LISTENING    20'
    )
}
$found = @(Get-StartupPortListener -Port 18082)
if ($found.Count -ne 2 -or @($found | Where-Object OwningProcess -ne 12).Count) { throw 'Incorrect TCP listener ownership.' }
if (@(Get-StartupPortListener -Port 3000).Count) { throw 'An unused port was recognized as occupied.' }
function netstat.exe { $global:LASTEXITCODE = 1 }
$rejected = $false
try { Get-StartupPortListener -Port 18082 } catch { $rejected = $true }
if (-not $rejected) { throw 'A failed port query must stop startup.' }
Write-Output 'PASS: IPv4/IPv6 listeners, unrelated connections and query failures.'
