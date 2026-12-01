$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$path = Join-Path $root 'scripts/Startup-Database.ps1'
. $path

$listener = New-Object System.Net.Sockets.TcpListener([Net.IPAddress]::Loopback, 0)
$listener.Start()
$port = ([Net.IPEndPoint]$listener.LocalEndpoint).Port
$listenerIsReady = Test-StartupTcpEndpoint -HostName '127.0.0.1' -Port $port
if (-not $listenerIsReady) { throw 'TCP readiness probe did not recognize the listening local port.' }
$listener.Stop()
$closedPortIsReady = Test-StartupTcpEndpoint -HostName '127.0.0.1' -Port $port -TimeoutMilliseconds 200
if ($closedPortIsReady) { throw 'A closed TCP port was reported as ready.' }

$script:probes = 0
$script:probeMode = 'retry'
function Test-StartupTcpEndpoint {
    param([string]$HostName, [int]$Port, [int]$TimeoutMilliseconds)
    if ($HostName -ne '127.0.0.1' -or $Port -ne 3306) { throw 'The configured endpoint was not preserved.' }
    $script:probes++
    if ($script:probeMode -eq 'fail') { return $false }
    return $script:probes -ge 3
}
function Start-Sleep { param([int]$Milliseconds) }
Wait-StartupTcpEndpoint -HostName '127.0.0.1' -Port 3306 -TimeoutSeconds 5 -IntervalMilliseconds 1
if ($script:probes -ne 3) { throw 'Database startup did not retry until the endpoint became ready.' }

$script:probeMode = 'fail'
$timedOut = $false
try { Wait-StartupTcpEndpoint -HostName '127.0.0.1' -Port 3306 -TimeoutSeconds 0 } catch { $timedOut = $_.Exception.Message.Contains('Database 127.0.0.1:3306 did not become ready within 0 seconds') }
if (-not $timedOut) { throw 'A database endpoint that stays unavailable must fail with an actionable timeout.' }

Write-Output 'PASS: MySQL readiness retries and bounded timeout.'

