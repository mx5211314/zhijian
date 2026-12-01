$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Import-MySqlEnv.ps1')
. (Join-Path $PSScriptRoot 'Import-MailEnv.ps1') -TestOnly
. (Join-Path $PSScriptRoot 'Import-AdminEnv.ps1') -TestOnly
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
    # 按命名约定自动覆盖新增模块，避免手工类名清单遗漏权限与并发回归。
    & './mvnw.cmd' -B '-Dtest=MySql*Test,!MySqlOperationsTest' test
    if ($LASTEXITCODE -ne 0) { throw 'MySQL 实库测试失败。' }
    # 运维备份要求数据库与私有文件目录成对隔离，使用既有一次性容器专项。
    & node (Join-Path $root 'scripts/test-operations-mysql.mjs')
    if ($LASTEXITCODE -ne 0) { throw 'MySQL 运维隔离测试失败。' }
} finally { Pop-Location; $env:BETWEEN_MYSQL_TEST = $previous }
