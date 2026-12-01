param([switch]$TestOnly)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$allowed = @('EMAIL_ENABLED','SMTP_HOST','SMTP_PORT','SMTP_USERNAME','SMTP_PASSWORD','SMTP_FROM','SMTP_SECURITY')
if ($TestOnly) {
    foreach ($key in $allowed) { Remove-Item -LiteralPath ('Env:' + $key) -ErrorAction SilentlyContinue }
    $env:EMAIL_ENABLED = 'false'
    # Windows 对空环境值的处理不同；禁用邮件时仍提供可绑定的安全默认端口。
    $env:SMTP_PORT = '587'
    $env:SMTP_SECURITY = 'STARTTLS'
    return
}
$file = Join-Path $root '.env.mail.local'
if (-not (Test-Path -LiteralPath $file)) { return }
foreach ($line in [IO.File]::ReadAllLines($file)) {
    if ([string]::IsNullOrWhiteSpace($line) -or $line.TrimStart().StartsWith('#')) { continue }
    $pair = $line.Split([char[]]@('='), 2, [StringSplitOptions]::None)
    if ($pair.Count -ne 2 -or $pair[0] -notin $allowed) { throw '本地邮件配置存在不支持的条目，已停止。' }
    [Environment]::SetEnvironmentVariable($pair[0], $pair[1], 'Process')
}
# 不输出地址、密码或授权码；启用状态由邮件服务自行校验。
