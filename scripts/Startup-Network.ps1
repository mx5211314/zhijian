function Get-StartupPortListener {
    param([int]$Port)
    # 直接读取 TCP 表，避免 Get-NetTCPConnection 的 CIM 提供程序长时间阻塞。
    $lines = @(& netstat.exe -ano)
    if ($LASTEXITCODE -ne 0) { throw '无法读取本机 TCP 端口表，已停止启动，避免误认其他服务。' }
    foreach ($line in $lines) {
        if ($line -match '^\s*TCP\s+\S+:(\d+)\s+(?:0\.0\.0\.0|\[::\]):0\s+\S+\s+(\d+)\s*$' -and [int]$Matches[1] -eq $Port) {
            [pscustomobject]@{ LocalPort = $Port; OwningProcess = [int]$Matches[2] }
        }
    }
}
