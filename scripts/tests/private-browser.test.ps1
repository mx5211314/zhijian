$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$tokens = $null
$errors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $root 'start-website.ps1'), [ref]$tokens, [ref]$errors)
if ($errors.Count) { throw '启动脚本解析失败' }
$function = $ast.Find({ param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Open-Website' }, $true)
Invoke-Expression $function.Extent.Text
$websiteUrl = 'http://xin521.zh.kg/'
$NoBrowser = $false
$script:browserCalls = @()
function Start-Process {
  param($FilePath, $ArgumentList, $ErrorAction)
  $script:browserCalls += @{ FilePath = $FilePath; ArgumentList = $ArgumentList }
}
function Test-Path { param($LiteralPath) return $true }
Open-Website
if ($script:browserCalls.Count -ne 1 -or $script:browserCalls[0].ArgumentList -notcontains '--incognito' -or $script:browserCalls[0].ArgumentList -notcontains $websiteUrl) { throw '未严格使用域名无痕打开' }
$NoBrowser = $true
Open-Website
if ($script:browserCalls.Count -ne 1) { throw 'NoBrowser 仍调用了浏览器' }
$NoBrowser = $false
function Test-Path { param($LiteralPath) return $false }
Open-Website
if ($script:browserCalls.Count -ne 1) { throw '没有无痕浏览器时回退了普通窗口' }
Write-Output '通过：只允许无痕、NoBrowser 不打开、缺少浏览器时不回退。测试未打开任何真实窗口。'
