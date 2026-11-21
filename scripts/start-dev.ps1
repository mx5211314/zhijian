param([switch]$SkipBuild, [ValidateSet('auto','mysql','h2')][string]$Database = 'auto')
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$runtime = Join-Path $root 'runtime'
$backend = Join-Path $root 'backend'
$frontend = Join-Path $root 'frontend'
if ($Database -eq 'auto') { $Database = if (Test-Path -LiteralPath (Join-Path $root '.env.mysql.local')) { 'mysql' } else { 'h2' } }
$springProfile = if ($Database -eq 'mysql') { 'mysql' } else { 'demo' }
if ($Database -eq 'mysql') { . (Join-Path $PSScriptRoot 'Import-MySqlEnv.ps1') }
New-Item -ItemType Directory -Path $runtime -Force | Out-Null
$statePath = Join-Path $runtime 'dev-processes.json'
if (Test-Path -LiteralPath $statePath) {
    $running = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
    $alive = @($running | Where-Object {
        $entry = $_
        $process = Get-CimInstance Win32_Process -Filter "ProcessId = $($entry.ProcessId)" -ErrorAction SilentlyContinue
        $process -and $process.CommandLine -and $entry.Marker -and $process.CommandLine.Contains([string]$entry.Marker)
    })
    if ($alive.Count -gt 0) { throw '已有开发进程记录，请先执行 ./scripts/stop-dev.ps1 再重新启动。' }
}
foreach ($port in @(5173, 18082)) {
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { throw "端口 $port 已被占用；不会停止其他项目的服务，请检查后再启动。" }
}

# 优先使用 Java 21，避免系统默认的新 JDK 与项目编译基线不一致。
$candidates = @()
if ($env:JAVA_HOME) { $candidates += $env:JAVA_HOME }
$jdks = Join-Path $env:USERPROFILE '.jdks'
if (Test-Path -LiteralPath $jdks) { $candidates += Get-ChildItem -LiteralPath $jdks -Directory | Where-Object Name -Match '21' | Select-Object -ExpandProperty FullName }
$programJava = Join-Path $env:ProgramFiles 'Java'
if (Test-Path -LiteralPath $programJava) { $candidates += Get-ChildItem -LiteralPath $programJava -Directory | Where-Object Name -Match '21' | Select-Object -ExpandProperty FullName }
$javaHome = $candidates | Where-Object { Test-Path -LiteralPath (Join-Path $_ 'bin/java.exe') } | Select-Object -First 1
if (-not $javaHome) { throw '未找到 Java 21。请安装 Java 21 并设置 JAVA_HOME。' }
$env:JAVA_HOME = $javaHome
$java = Join-Path $javaHome 'bin/java.exe'
$node = (Get-Command node.exe -ErrorAction Stop).Source
$npm = (Get-Command npm.cmd -ErrorAction Stop).Source

if (-not (Test-Path -LiteralPath (Join-Path $frontend 'node_modules'))) {
    Push-Location $frontend
    try { & $npm ci; if ($LASTEXITCODE -ne 0) { throw '前端依赖安装失败。' } } finally { Pop-Location }
}
$jar = Join-Path $backend 'target/zhijian-api.jar'
if (-not $SkipBuild -or -not (Test-Path -LiteralPath $jar)) {
    Push-Location $backend
    try { & './mvnw.cmd' -B -q -DskipTests package; if ($LASTEXITCODE -ne 0) { throw '后端构建失败，请查看上面的错误。' } } finally { Pop-Location }
}

# 运行副本避免 Windows 锁住 target，使后续构建和测试仍可执行。
$runtimeJar = Join-Path $runtime 'zhijian-api-dev.jar'
Copy-Item -LiteralPath $jar -Destination $runtimeJar -Force
$processes = @()
try {
    $api = Start-Process -FilePath $java -ArgumentList @('-jar', ('"' + $runtimeJar + '"'), ('--spring.profiles.active=' + $springProfile), '--server.port=18082') -WorkingDirectory $backend -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runtime 'backend.log') -RedirectStandardError (Join-Path $runtime 'backend.error.log')
    $processes += @{ ProcessId = $api.Id; Executable = $java; Marker = $runtimeJar; Role = 'backend' }
    $vite = Join-Path $frontend 'node_modules/vite/bin/vite.js'
    $web = Start-Process -FilePath $node -ArgumentList @(('"' + $vite + '"'), '--host', '127.0.0.1', '--port', '5173') -WorkingDirectory $frontend -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runtime 'frontend.log') -RedirectStandardError (Join-Path $runtime 'frontend.error.log')
    $processes += @{ ProcessId = $web.Id; Executable = $node; Marker = $vite; Role = 'frontend' }
    $processes | ConvertTo-Json | Set-Content -LiteralPath $statePath -Encoding UTF8
    $ready = $false
    for ($i = 0; $i -lt 45; $i++) {
        Start-Sleep -Milliseconds 1000
        try {
            $a = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:18082/api/auth/config' -TimeoutSec 2
            $w = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5173' -TimeoutSec 2
            if ($a.StatusCode -eq 200 -and $w.StatusCode -eq 200) { $ready = $true; break }
        } catch {}
        if ($api.HasExited -or $web.HasExited) { break }
    }
    if (-not $ready) { throw '服务未能按时启动，请检查 runtime 中的日志，然后执行 stop-dev.ps1 清理本次进程。' }
    Write-Output '之间已启动：http://127.0.0.1:5173'
    Write-Output "数据库模式：$Database"
    Write-Output 'API：http://127.0.0.1:18082/api/auth/config'
    Write-Output '停止：./scripts/stop-dev.ps1'
} catch {
    $processes | ConvertTo-Json | Set-Content -LiteralPath $statePath -Encoding UTF8
    throw
}
