param([switch]$MySql, [switch]$Full)
$ErrorActionPreference = 'Stop'
if ($MySql -and $Full) { throw '请分别执行默认全量测试和 MySQL 权限矩阵。' }
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$kind = if ($MySql) { 'mysql' } elseif ($Full) { 'full' } else { 'h2' }
$snapshot = Join-Path $root ('runtime/permission-matrix/' + $kind + '-' + [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss') + '-' + [Guid]::NewGuid().ToString('N').Substring(0, 6))
New-Item -ItemType Directory -Path $snapshot -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $root 'backend/pom.xml') -Destination $snapshot
New-Item -ItemType Directory -Path (Join-Path $snapshot 'src') -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $root 'backend/src/main') -Destination (Join-Path $snapshot 'src') -Recurse
New-Item -ItemType Directory -Path (Join-Path $snapshot 'src/test') -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $root 'backend/src/test/resources') -Destination (Join-Path $snapshot 'src/test') -Recurse
if ($Full) {
    Copy-Item -LiteralPath (Join-Path $root 'backend/src/test/java') -Destination (Join-Path $snapshot 'src/test') -Recurse
} else {
    $testSources = Join-Path $snapshot 'src/test/java/cn/between'
    New-Item -ItemType Directory -Path $testSources -Force | Out-Null
    foreach ($name in @('PermissionMatrixIntegrationTest.java', 'MySqlPermissionMatrixTest.java')) {
        Copy-Item -LiteralPath (Join-Path $root ('backend/src/test/java/cn/between/' + $name)) -Destination $testSources
    }
}
# 记录被验证的准确源码；并行任务后续修改不自动算作本次已验证。
$manifest = Get-ChildItem -LiteralPath (Join-Path $snapshot 'src') -File -Recurse | ForEach-Object {
    [ordered]@{ path = [IO.Path]::GetRelativePath($snapshot, $_.FullName); sha256 = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash }
}
$manifest | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath (Join-Path $snapshot 'source-manifest.json') -Encoding utf8
$previous = @{}
$names = @(Get-ChildItem Env: | Where-Object { $_.Name -match '^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_)' } | ForEach-Object { $_.Name })
foreach ($name in ($names + @('JAVA_HOME', 'PATH') | Select-Object -Unique)) {
    $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
}
foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $null, 'Process') }
$container = 'zhijian-permissions-' + [Guid]::NewGuid().ToString('N').Substring(0, 10)
$envFile = Join-Path $snapshot 'temporary-mysql.env'
$created = $false
$exitCode = 1
try {
    if (-not $env:JAVA_HOME -or -not (Test-Path -LiteralPath (Join-Path $env:JAVA_HOME 'bin/java.exe'))) {
        $jdk = Get-ChildItem -LiteralPath (Join-Path $env:USERPROFILE '.jdks') -Directory | Where-Object { $_.Name -match '21' -and (Test-Path -LiteralPath (Join-Path $_.FullName 'bin/java.exe')) } | Select-Object -First 1
        if (-not $jdk) { throw '需要 Java 21，请设置 JAVA_HOME。' }
        $env:JAVA_HOME = $jdk.FullName
    }
    $env:PATH = (Join-Path $env:JAVA_HOME 'bin') + [IO.Path]::PathSeparator + $env:PATH
    if ($MySql) {
        # 只复用本机镜像，临时容器使用独立内存库和动态本机端口。
        $image = & docker inspect mysql --format '{{.Image}}'
        if ($LASTEXITCODE -ne 0) { throw '未找到本机 mysql 容器使用的镜像。' }
        $password = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
        $rootPassword = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
        @(
            ('MYSQL_ROOT_PASSWORD=' + $rootPassword)
            'MYSQL_DATABASE=zhijian_test_db'
            'MYSQL_USER=zhijian_test'
            ('MYSQL_PASSWORD=' + $password)
        ) | Set-Content -LiteralPath $envFile -Encoding utf8NoBOM
        & docker run -d --rm --name $container --env-file $envFile --tmpfs '/var/lib/mysql:rw,nosuid,nodev,size=1g' --publish '127.0.0.1::3306' $image --innodb-buffer-pool-size=64M --skip-log-bin | Out-Null
        if ($LASTEXITCODE -ne 0) { throw '独立 MySQL 启动失败。' }
        $created = $true
        Remove-Item -LiteralPath $envFile
        $ready = $false
        for ($attempt = 0; $attempt -lt 60; $attempt++) {
            & docker exec $container sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -uzhijian_test zhijian_test_db -N -e "SELECT 1"' 2>$null | Out-Null
            if ($LASTEXITCODE -eq 0) { $ready = $true; break }
            Start-Sleep -Seconds 1
        }
        if (-not $ready) { throw '独立 MySQL 未按时就绪。' }
        $address = (& docker port $container '3306/tcp').Trim()
        if ($address -notmatch '^127\.0\.0\.1:\d+$') { throw 'MySQL 没有绑定独立本机端口。' }
        $env:BETWEEN_MYSQL_TEST = 'true'
        $env:MYSQL_TEST_URL = 'jdbc:mysql://' + $address + '/zhijian_test_db?useUnicode=true&characterEncoding=utf8&serverTimezone=UTC&forceConnectionTimeZoneToSession=true&sslMode=DISABLED'
        $env:MYSQL_TEST_USERNAME = 'zhijian_test'
        $env:MYSQL_TEST_PASSWORD = $password
    }
    $arguments = @('-B', '-f', (Join-Path $snapshot 'pom.xml'))
    if (-not $Full) { $arguments += '-Dtest=' + $(if ($MySql) { 'MySqlPermissionMatrixTest' } else { 'PermissionMatrixIntegrationTest' }) }
    $arguments += 'test'
    Write-Output ('使用独立源码与构建目录：' + $snapshot)
    Push-Location $snapshot
    try { & (Join-Path $root 'backend/mvnw.cmd') @arguments; $exitCode = $LASTEXITCODE } finally { Pop-Location }
    $totals = [ordered]@{ tests = 0; failures = 0; errors = 0; skipped = 0 }
    $reportDir = Join-Path $snapshot 'target/surefire-reports'
    if (Test-Path -LiteralPath $reportDir) {
        foreach ($file in Get-ChildItem -LiteralPath $reportDir -Filter 'TEST-*.xml' -File) {
            [xml]$report = Get-Content -LiteralPath $file.FullName -Raw
            foreach ($key in @($totals.Keys)) { $totals[$key] += [int]$report.testsuite.GetAttribute($key) }
        }
    }
    [ordered]@{ mysql = [bool]$MySql; full = [bool]$Full; exitCode = $exitCode; result = $totals } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $snapshot 'verification.json') -Encoding utf8
    Write-Output ('验证统计：' + ($totals | ConvertTo-Json -Compress))
    if ($exitCode -ne 0) { throw '测试未通过，请查看本次独立目录的 surefire-reports。' }
    if ($totals.tests -eq 0 -or (-not $Full -and $totals.skipped -gt 0)) { throw '权限矩阵未实际执行，不能视为通过。' }
} finally {
    if ($created) { & docker stop -t 3 $container | Out-Null }
    if (Test-Path -LiteralPath $envFile) { Remove-Item -LiteralPath $envFile }
    foreach ($name in @('BETWEEN_MYSQL_TEST', 'MYSQL_TEST_URL', 'MYSQL_TEST_USERNAME', 'MYSQL_TEST_PASSWORD')) { [Environment]::SetEnvironmentVariable($name, $null, 'Process') }
    foreach ($name in $previous.Keys) { [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process') }
}
