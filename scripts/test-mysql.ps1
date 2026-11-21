$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Import-MySqlEnv.ps1')
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
if (-not $env:JAVA_HOME) {
    $jdks = Join-Path $env:USERPROFILE '.jdks'
    $jdk = Get-ChildItem -LiteralPath $jdks -Directory | Where-Object { $_.Name -match '21' -and (Test-Path -LiteralPath (Join-Path $_.FullName 'bin/java.exe')) } | Select-Object -First 1
    if (-not $jdk) { throw '未找到 Java 21，请设置 JAVA_HOME。' }
    $env:JAVA_HOME = $jdk.FullName
}
$previous = $env:BETWEEN_MYSQL_TEST
$env:BETWEEN_MYSQL_TEST = 'true'
Push-Location (Join-Path $root 'backend')
try {
    # 真实 MySQL 测试只连接独立的 zhijian_test_db，不触碰主库。
    & './mvnw.cmd' -B '-Dtest=MySqlIntegrationTest,MySqlDatabaseGuardTest,MySqlAccountSecurityTest,MySqlCircleManagementTest,MySqlContentEditingTest,MySqlCirclePhotoTest,MySqlCommunitySafetyTest,MySqlRuntimeReadinessTest,MySqlCircleAppearanceTest' test
    if ($LASTEXITCODE -ne 0) { throw 'MySQL 实库测试失败。' }
} finally { Pop-Location; $env:BETWEEN_MYSQL_TEST = $previous }
