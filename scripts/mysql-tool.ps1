param([Parameter(Mandatory=$true)][ValidateSet('prepare','inspect-source','migrate','verify','permissions','repair-comments','comments')][string]$Action, [string]$SourcePath)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Import-MySqlEnv.ps1')
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
if (-not $env:JAVA_HOME) {
    $jdk = Get-ChildItem -LiteralPath (Join-Path $env:USERPROFILE '.jdks') -Directory | Where-Object { $_.Name -match '21' -and (Test-Path -LiteralPath (Join-Path $_.FullName 'bin/java.exe')) } | Select-Object -First 1
    if (-not $jdk) { throw '未找到 Java 21。' }
    $env:JAVA_HOME = $jdk.FullName
}
$runtime = Join-Path $root 'runtime'
New-Item -ItemType Directory -Path $runtime -Force | Out-Null
$classpathFile = Join-Path $runtime 'jdbc-classpath.txt'
if (-not (Test-Path -LiteralPath $classpathFile)) {
    Push-Location (Join-Path $root 'backend')
    try { & './mvnw.cmd' -B -q dependency:build-classpath '-Dmdep.outputFile=../runtime/jdbc-classpath.txt'; if ($LASTEXITCODE -ne 0) { throw '生成 JDBC classpath 失败。' } } finally { Pop-Location }
}
$previousSource = $env:H2_SOURCE_PATH
if ($SourcePath) { $env:H2_SOURCE_PATH = [IO.Path]::GetFullPath($SourcePath) }
Push-Location $root
try {
    & (Join-Path $env:JAVA_HOME 'bin/java.exe') '-Dfile.encoding=UTF-8' '-cp' ([IO.File]::ReadAllText($classpathFile).Trim()) (Join-Path $PSScriptRoot 'db/MySqlTools.java') $Action
    if ($LASTEXITCODE -ne 0) { throw "MySQL 工具执行失败：$Action" }
} finally { Pop-Location; $env:H2_SOURCE_PATH = $previousSource }
