param([switch]$TestOnly)
$ErrorActionPreference = 'Stop'
if ($TestOnly) {
    Remove-Item -LiteralPath Env:BETWEEN_ADMIN_IDS -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath Env:BETWEEN_MAIL_CONFIG_FILE -ErrorAction SilentlyContinue
    return
}
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$file = Join-Path $root '.env.admin.local'
if (-not (Test-Path -LiteralPath $file)) { return }
foreach ($line in [IO.File]::ReadAllLines($file)) {
    if ([string]::IsNullOrWhiteSpace($line) -or $line.TrimStart().StartsWith('#')) { continue }
    $pair = $line.Split([char[]]@('='), 2, [StringSplitOptions]::None)
    if ($pair.Count -ne 2 -or $pair[0] -ne 'BETWEEN_ADMIN_IDS' -or $pair[1] -notmatch '^[1-9][0-9]*(,[1-9][0-9]*)*$') { throw '管理权限配置仅支持正整数账号 ID，未载入。' }
    [Environment]::SetEnvironmentVariable('BETWEEN_ADMIN_IDS', $pair[1], 'Process')
}
$env:BETWEEN_MAIL_CONFIG_FILE = Join-Path $root '.env.mail.local'
