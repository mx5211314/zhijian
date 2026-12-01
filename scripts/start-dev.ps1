param([switch]$SkipBuild, [switch]$Rebuild, [ValidateSet('auto','mysql','h2')][string]$Database = 'auto')
$ErrorActionPreference = 'Stop'
$startupTimer = [Diagnostics.Stopwatch]::StartNew()
if ($SkipBuild -and $Rebuild) { throw 'Rebuild 和 SkipBuild 不能同时使用。' }
Write-Output '检查本项目服务与运行环境…'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$runtime = Join-Path $root 'runtime'
$backend = Join-Path $root 'backend'
$frontend = Join-Path $root 'frontend'
if ($Database -eq 'auto') { $Database = if (Test-Path -LiteralPath (Join-Path $root '.env.mysql.local')) { 'mysql' } else { 'h2' } }
$springProfile = if ($Database -eq 'mysql') { 'mysql' } else { 'demo' }
if ($Database -eq 'mysql') { . (Join-Path $PSScriptRoot 'Import-MySqlEnv.ps1') }
. (Join-Path $PSScriptRoot 'Import-MailEnv.ps1')
. (Join-Path $PSScriptRoot 'Import-AdminEnv.ps1')
. (Join-Path $PSScriptRoot 'Startup-Network.ps1')
. (Join-Path $PSScriptRoot 'Startup-Process.ps1')
. (Join-Path $PSScriptRoot 'Startup-Database.ps1')

# 先解析运行时可执行文件，以完整路径识别本项目进程，避免误认其他 Java / Node 服务。
$candidates = @()
if ($env:JAVA_HOME) { $candidates += $env:JAVA_HOME }
$jdks = Join-Path $env:USERPROFILE '.jdks'
if (Test-Path -LiteralPath $jdks) { $candidates += Get-ChildItem -LiteralPath $jdks -Directory | Where-Object Name -Match '21' | Select-Object -ExpandProperty FullName }
$programJava = Join-Path $env:ProgramFiles 'Java'
if (Test-Path -LiteralPath $programJava) { $candidates += Get-ChildItem -LiteralPath $programJava -Directory | Where-Object Name -Match '21' | Select-Object -ExpandProperty FullName }
$javaHomes = @($candidates | Where-Object { Test-Path -LiteralPath (Join-Path $_ 'bin/java.exe') } | Select-Object -Unique)
if (-not $javaHomes.Count) { throw '未找到 Java 21。请安装 Java 21 并设置 JAVA_HOME。' }
$javaHome = $javaHomes[0]
$env:JAVA_HOME = $javaHome
$java = Join-Path $javaHome 'bin/java.exe'
$node = (Get-Command node.exe -ErrorAction Stop).Source
New-Item -ItemType Directory -Path $runtime -Force | Out-Null
$statePath = Join-Path $runtime 'dev-processes.json'
function Get-DevServiceProcess {
    param([int]$Port, [string]$Marker, [string]$ExecutableName)
    # JDK 安装路径可能因启动入口不同而变化；以可执行文件类型和项目专属完整参数确认归属。
    $argument = '(?:^|\s)(?:"' + [regex]::Escape($Marker) + '"|' + [regex]::Escape($Marker) + ')(?=\s|$)'
    $owned = @(Get-StartupProcess -Name $ExecutableName | Where-Object {
        $_.ExecutablePath -and [IO.Path]::GetFileName($_.ExecutablePath) -ieq $ExecutableName -and $_.CommandLine -and $_.CommandLine -imatch $argument
    })
    foreach ($listener in @(Get-StartupPortListener -Port $Port)) {
        if ($listener.OwningProcess -notin @($owned | ForEach-Object { $_.ProcessId })) {
            throw "端口 $Port 已被其他服务占用（PID $($listener.OwningProcess)）；无法确认属于本项目，请检查后再启动。"
        }
    }
    if ($owned.Count -gt 1) { throw "发现多个本项目 $ExecutableName 服务，请先检查进程后再启动。" }
    # 尚在启动、未监听端口的进程也保留，避免重复运行或覆盖被锁住的 JAR。
    if ($owned.Count -eq 1) { return $owned[0] }
}

$runtimeJar = Join-Path $runtime 'zhijian-api-dev.jar'
$vite = Join-Path $frontend 'node_modules/vite/bin/vite.js'
$api = Get-DevServiceProcess -Port 18082 -Marker $runtimeJar -ExecutableName 'java.exe'
$web = Get-DevServiceProcess -Port 5173 -Marker $vite -ExecutableName 'node.exe'
if ($api -and $api.CommandLine -notmatch ('(?:^|\s)--spring\.profiles\.active=' + $springProfile + '(?=\s|$)')) {
    throw "本项目后端已运行，但数据库模式与 $Database 不符；请先执行 ./scripts/stop-dev.ps1，再切换模式。"
}
$processes = @()
if ($api) {
    $apiId = $api.ProcessId
    $processes += @{ ProcessId = $apiId; Executable = $api.ExecutablePath; Marker = $runtimeJar; Role = 'backend' }
    Write-Output "复用本项目后端进程 $apiId。"
}
if ($web) {
    $webId = $web.ProcessId
    $processes += @{ ProcessId = $webId; Executable = $web.ExecutablePath; Marker = $vite; Role = 'frontend' }
    Write-Output "复用本项目前端进程 $webId。"
}
# 记录丢失、内容损坏或 PID 过期时，直接根据实际进程重建。
ConvertTo-Json -InputObject @($processes) | Set-Content -LiteralPath $statePath -Encoding UTF8

$npm = (Get-Command npm.cmd -ErrorAction Stop).Source

if (-not (Test-Path -LiteralPath (Join-Path $frontend 'node_modules'))) {
    Push-Location $frontend
    try { & $npm ci; if ($LASTEXITCODE -ne 0) { throw '前端依赖安装失败。' } } finally { Pop-Location }
}
$jar = Join-Path $backend 'target/zhijian-api.jar'
if (-not $api) {
    $buildArgs = @((Join-Path $PSScriptRoot 'build-startup.mjs'), 'backend')
    if ($SkipBuild) { $buildArgs += '--skip-build' }
    if ($Rebuild) { $buildArgs += '--rebuild' }
    & $node @buildArgs
    if ($LASTEXITCODE -ne 0) { throw '后端构建失败，请查看上面的错误。' }
}

try {
    if (-not $api) {
        if ($Database -eq 'mysql') {
            $databaseUri = [Uri]($env:DB_URL -replace '^jdbc:', '')
            Write-Output ('等待本机 MySQL {0}:{1} 就绪…' -f $databaseUri.Host, $databaseUri.Port)
            Wait-StartupTcpEndpoint -HostName $databaseUri.Host -Port $databaseUri.Port
        }
        # 只在新启动后端时复制运行副本，复用时不覆盖正在使用的 JAR。
        Copy-Item -LiteralPath $jar -Destination $runtimeJar -Force
        $api = Start-Process -FilePath $java -ArgumentList @('-jar', ('"' + $runtimeJar + '"'), ('--spring.profiles.active=' + $springProfile), '--server.port=18082') -WorkingDirectory $backend -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runtime 'backend.log') -RedirectStandardError (Join-Path $runtime 'backend.error.log')
        $apiId = $api.Id
        $processes += @{ ProcessId = $apiId; Executable = $java; Marker = $runtimeJar; Role = 'backend' }
        ConvertTo-Json -InputObject @($processes) | Set-Content -LiteralPath $statePath -Encoding UTF8
    }
    if (-not $web) {
        $web = Start-Process -FilePath $node -ArgumentList @(('"' + $vite + '"'), '--host', '127.0.0.1', '--port', '5173', '--strictPort') -WorkingDirectory $frontend -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runtime 'frontend.log') -RedirectStandardError (Join-Path $runtime 'frontend.error.log')
        $webId = $web.Id
        $processes += @{ ProcessId = $webId; Executable = $node; Marker = $vite; Role = 'frontend' }
        ConvertTo-Json -InputObject @($processes) | Set-Content -LiteralPath $statePath -Encoding UTF8
    }
    Write-Output '等待本地 API、数据库与预览页面就绪…'
    $ready = $false
    for ($i = 0; $i -lt 45; $i++) {
        try {
            $a = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:18082/api/auth/config' -TimeoutSec 2
            $h = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:18082/api/health/ready' -TimeoutSec 2
            $w = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5173' -TimeoutSec 2
            if ($a.StatusCode -eq 200 -and $h.StatusCode -eq 200 -and $w.StatusCode -eq 200) { $ready = $true; break }
        } catch {}
        if (-not (Get-Process -Id $apiId -ErrorAction SilentlyContinue) -or -not (Get-Process -Id $webId -ErrorAction SilentlyContinue)) { break }
        Start-Sleep -Milliseconds 1000
    }
    if (-not $ready) {
        $backendExited = $apiId -and -not (Get-Process -Id $apiId -ErrorAction SilentlyContinue)
        if ($backendExited) {
            $logTail = @()
            foreach ($logName in @('runtime/backend.log', 'runtime/backend.error.log')) {
                $logPath = Join-Path $root $logName
                if (-not (Test-Path -LiteralPath $logPath)) { continue }
                $tail = @(Get-Content -LiteralPath $logPath -Tail 30 -ErrorAction SilentlyContinue)
                if ($tail.Count) {
                    $logTail += '[' + $logName + ']' + [Environment]::NewLine + ($tail -join [Environment]::NewLine)
                }
            }
            if ($logTail.Count) {
                throw ('后端进程已退出，启动日志尾部：' + [Environment]::NewLine + ($logTail -join ([Environment]::NewLine + [Environment]::NewLine)))
            }
            throw '后端进程已退出，但 runtime 中没有可读取的启动日志。'
        }
        throw '服务未能按时启动，请检查 runtime 中的日志，然后执行 stop-dev.ps1 清理本次进程。'
    }
    Write-Output '之间已启动：http://127.0.0.1:5173'
    Write-Output "数据库模式：$Database"
    Write-Output 'API：http://127.0.0.1:18082/api/auth/config'
    Write-Output '停止：./scripts/stop-dev.ps1'
    Write-Output ('本地服务检查完成，耗时 {0:N1} 秒。' -f $startupTimer.Elapsed.TotalSeconds)
} catch {
    ConvertTo-Json -InputObject @($processes) | Set-Content -LiteralPath $statePath -Encoding UTF8
    throw
}
