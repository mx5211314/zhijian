$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$configFile = Join-Path $projectRoot '.env.mysql.local'
if (-not (Test-Path -LiteralPath $configFile)) { throw '缺少 .env.mysql.local，请先运行 node scripts/setup-local-mysql.mjs。' }
$allowed = @('DB_URL','DB_USERNAME','DB_PASSWORD','DB_MIGRATION_USERNAME','DB_MIGRATION_PASSWORD','MYSQL_TEST_URL','MYSQL_TEST_USERNAME','MYSQL_TEST_PASSWORD')
foreach ($line in [IO.File]::ReadAllLines($configFile)) {
    if ($line.TrimStart().StartsWith('#') -or [string]::IsNullOrWhiteSpace($line)) { continue }
    $pair = $line.Split([char[]]@('='), 2, [StringSplitOptions]::None)
    if ($pair.Count -ne 2 -or $pair[0] -notin $allowed) { throw '本地 MySQL 配置存在不支持的条目，已停止。' }
    [Environment]::SetEnvironmentVariable($pair[0], $pair[1], 'Process')
}
foreach ($key in $allowed) { if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($key, 'Process'))) { throw "缺少 MySQL 配置项 $key。" } }
if ($env:DB_URL -notmatch '^jdbc:mysql://127[.]0[.]0[.]1:330(6|7)/zhijian_db[?]' -or $env:MYSQL_TEST_URL -notmatch '^jdbc:mysql://127[.]0[.]0[.]1:330(6|7)/zhijian_test_db[?]') { throw '本地配置必须使用项目独立主库 / 测试库，已拒绝连接其他数据库。' }
