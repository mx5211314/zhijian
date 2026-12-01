$ErrorActionPreference = 'Stop'
$keys = @('EMAIL_ENABLED','SMTP_HOST','SMTP_PORT','SMTP_USERNAME','SMTP_PASSWORD','SMTP_FROM','SMTP_SECURITY')
$previous = @{}
foreach ($key in $keys) { $previous[$key] = [Environment]::GetEnvironmentVariable($key, 'Process') }
try {
    $env:EMAIL_ENABLED = 'true'
    $env:SMTP_PORT = ''
    $env:SMTP_HOST = 'real-provider-must-not-be-used.test'
    $env:SMTP_PASSWORD = 'not-a-real-password'
    . (Join-Path $PSScriptRoot '../Import-MailEnv.ps1') -TestOnly
    if ($env:EMAIL_ENABLED -ne 'false' -or $env:SMTP_PORT -ne '587' -or $env:SMTP_SECURITY -ne 'STARTTLS') { throw '测试邮件默认值不正确。' }
    if (-not [string]::IsNullOrEmpty($env:SMTP_HOST) -or -not [string]::IsNullOrEmpty($env:SMTP_PASSWORD)) { throw '测试进程仍带有实际 SMTP 配置。' }
    Write-Output '邮件测试环境隔离通过：禁用真实发送，清空实际主机和凭据，端口默认值有效。'
} finally {
    foreach ($key in $keys) {
        if ($null -eq $previous[$key]) { Remove-Item -LiteralPath ('Env:' + $key) -ErrorAction SilentlyContinue }
        else { [Environment]::SetEnvironmentVariable($key, $previous[$key], 'Process') }
    }
}
