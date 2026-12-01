$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))

function Read-FunctionDefinition {
    param([string]$Path, [string]$Name)
    $tokens = $null
    $errors = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseFile($Path, [ref]$tokens, [ref]$errors)
    if ($errors.Count) { throw "脚本解析失败：$Path" }
    $definition = $ast.Find({ param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $Name }, $true)
    if (-not $definition) { throw "没有找到函数：$Name" }
    return $definition.Extent.Text
}

function Assert-Throws {
    param([scriptblock]$Action, [string]$Message)
    try { & $Action; throw '预期拒绝，但操作成功。' } catch {
        if ($_.Exception.Message -eq '预期拒绝，但操作成功。') { throw }
        if (-not $_.Exception.Message.Contains($Message)) { throw }
    }
}

Invoke-Expression (Read-FunctionDefinition (Join-Path $root 'scripts/start-dev.ps1') 'Get-DevServiceProcess')
Invoke-Expression (Read-FunctionDefinition (Join-Path $root 'scripts/stop-dev.ps1') 'Get-ProjectDevProcesses')

# 替换系统查询，仅验证归属判断，不读取、启动或停止真实服务。
$script:mockProcesses = @()
$script:mockListeners = @()
$script:processQueryFails = $false
function Get-StartupProcess {
    param([string[]]$Name, [int]$ProcessId)
    if ($script:processQueryFails) { throw '进程参数读取失败' }
    if ($ProcessId) {
        return $script:mockProcesses | Where-Object ProcessId -eq $ProcessId
    }
    return $script:mockProcesses
}
function Get-StartupPortListener { param($Port) return $script:mockListeners }

$marker = Join-Path $root 'runtime/zhijian-api-dev.jar'
$vite = Join-Path $root 'frontend/node_modules/vite/bin/vite.js'
$java = 'C:\Java\bin\java.exe'
$node = 'C:\Node\node.exe'
$api = [pscustomobject]@{ ProcessId = 20644; ExecutablePath = $java; CommandLine = '"' + $java + '" -jar "' + $marker + '" --spring.profiles.active=mysql --server.port=18082' }
$web = [pscustomobject]@{ ProcessId = 12340; ExecutablePath = $node; CommandLine = '"' + $node + '" "' + $vite + '" --host 127.0.0.1' }
$script:mockProcesses = @($api, $web)
$script:mockListeners = @([pscustomobject]@{ LocalPort = 18082; OwningProcess = 20644 })
$found = Get-DevServiceProcess -Port 18082 -Marker $marker -ExecutableName 'java.exe'
if ($found.ProcessId -ne 20644) { throw '未识别出带本项目精确启动参数的后端进程。' }

# 同一项目 JAR 从另一套 Java 21 路径启动时仍可复用。
$api.ExecutablePath = 'C:\Other\java.exe'
$found = Get-DevServiceProcess -Port 18082 -Marker $marker -ExecutableName 'java.exe'
if ($found.ProcessId -ne 20644) { throw '更换 Java 安装路径后未能识别本项目后端。' }

# 启动参数只有相似前缀而非完整 JAR 路径时，不得把外部进程认作项目服务。
$api.CommandLine = '"' + $java + '" -jar "' + ($marker + '.backup') + '"'
Assert-Throws { Get-DevServiceProcess -Port 18082 -Marker $marker -ExecutableName 'java.exe' } '其他服务占用'

# 错误 PID 记录不得误停；即使没有记录，也从精确启动参数恢复。
$api.CommandLine = '"' + $java + '" -jar "' + $marker + '" --spring.profiles.active=mysql'
$found = @(Get-ProjectDevProcesses -Root $root -Records @())
if ($found.Count -ne 2 -or @($found | Where-Object Role -eq 'backend').Count -ne 1 -or @($found | Where-Object Role -eq 'frontend').Count -ne 1) { throw '没有进程记录时未能按精确参数恢复前后端进程。' }
$wrongRecord = @{ ProcessId = 20644; Executable = 'C:\Other\java.exe'; Marker = $marker; Role = 'backend' }
$found = @(Get-ProjectDevProcesses -Root $root -Records @($wrongRecord))
if ($found.Count -ne 2 -or @($found | Where-Object Role -eq 'backend').Count -ne 1) { throw '错误记录没有被精确进程识别安全恢复。' }
$invalidRecord = @{ ProcessId = 20644; Executable = 'C:\Other\java.exe'; Marker = 'C:\Other\runtime\zhijian-api-dev.jar'; Role = 'backend' }
$found = @(Get-ProjectDevProcesses -Root $root -Records @($invalidRecord))
if (@($found | Where-Object ProcessId -eq 20644).Count -ne 1) { throw '错误项目记录造成误认。' }

$script:mockProcesses = @()
$script:mockListeners = @([pscustomobject]@{ LocalPort = 18082; OwningProcess = 99 })
Assert-Throws { Get-DevServiceProcess -Port 18082 -Marker $marker -ExecutableName 'java.exe' } '其他服务占用'
$script:processQueryFails = $true
Assert-Throws { Get-DevServiceProcess -Port 18082 -Marker $marker -ExecutableName 'java.exe' } '进程参数读取失败'
Assert-Throws { Get-ProjectDevProcesses -Root $root -Records @() } '进程参数读取失败'
Write-Output '通过：不同 Java 安装路径下的服务识别、精确参数、端口冲突及停止记录恢复符合预期；未操作真实进程。'
