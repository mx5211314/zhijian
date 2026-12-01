function Test-StartupTcpEndpoint {
    param([string]$HostName, [int]$Port, [int]$TimeoutMilliseconds = 1500)
    $client = New-Object System.Net.Sockets.TcpClient
    $connection = $null
    try {
        $connection = $client.BeginConnect($HostName, $Port, $null, $null)
        if (-not $connection.AsyncWaitHandle.WaitOne($TimeoutMilliseconds)) { return $false }
        $client.EndConnect($connection)
        return $true
    } catch {
        return $false
    } finally {
        if ($connection) { $connection.AsyncWaitHandle.Close() }
        $client.Close()
    }
}

function Wait-StartupTcpEndpoint {
    param(
        [string]$HostName,
        [int]$Port,
        [int]$TimeoutSeconds = 60,
        [int]$IntervalMilliseconds = 1000
    )
    $timeoutMilliseconds = [Math]::Max(0, $TimeoutSeconds * 1000)
    $timer = [Diagnostics.Stopwatch]::StartNew()
    $firstProbe = $true
    do {
        $remainingMilliseconds = [Math]::Max(0, $timeoutMilliseconds - $timer.Elapsed.TotalMilliseconds)
        if (-not $firstProbe -and $remainingMilliseconds -le 0) { break }
        $probeTimeout = [int][Math]::Min(1500, $remainingMilliseconds)
        $isReady = Test-StartupTcpEndpoint -HostName $HostName -Port $Port -TimeoutMilliseconds $probeTimeout
        $firstProbe = $false
        if ($isReady) { return }
        $remainingMilliseconds = [Math]::Max(0, $timeoutMilliseconds - $timer.Elapsed.TotalMilliseconds)
        if ($remainingMilliseconds -le 0) { break }
        $sleepMilliseconds = [int][Math]::Min($IntervalMilliseconds, $remainingMilliseconds)
        if ($sleepMilliseconds -gt 0) { Start-Sleep -Milliseconds $sleepMilliseconds }
    } while ($true)
    throw ('Database {0}:{1} did not become ready within {2} seconds. Check the local MySQL service or container and retry.' -f $HostName, $Port, $TimeoutSeconds)
}

