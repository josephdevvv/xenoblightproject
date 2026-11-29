<#
.SYNOPSIS
  Uploads a file or folder from this project to the VPS (under remoteRoot, default the "incoming" folder).
  The local project is the source of truth: only paths inside the project are sent. Writing to a remote path that
  already exists (it would be overwritten) needs -Approved.
.EXAMPLE
  .\ops\vps\Send-VpsFiles.ps1 -LocalPath dist\index.html
  .\ops\vps\Send-VpsFiles.ps1 -LocalPath docs -RemotePath incoming/docs -Approved
#>
param([Parameter(Mandatory)][string]$LocalPath, [string]$RemotePath = '', [switch]$Approved)
Import-Module (Join-Path $PSScriptRoot 'VpsCommon.psm1') -Force
$root = Get-VpsProjectRoot
$full = (Resolve-Path $LocalPath).Path
if (-not $full.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) { throw "Only files inside the project are uploaded: $full" }
if ($full -match '\\(\.env[^\\]*|\.git|node_modules)(\\|$)' -or (Split-Path $full -Leaf) -eq 'vps.config.json') { throw "Refusing to upload secrets / repository internals: $full" }
$name = Split-Path $full -Leaf
if (-not $RemotePath) { $RemotePath = "incoming/$name" }
$target = ConvertTo-RemotePath $RemotePath
$parent = $target.Substring(0, $target.LastIndexOf('/'))
$exists = (Invoke-VpsPowerShell -Script "Test-Path -LiteralPath '$target'") -eq 'True'
if ($exists) { Assert-VpsApproved -Approved $Approved -Action "Overwrite $target on the server" -Plan @("upload $full", "replaces the existing $target") }
Invoke-VpsPowerShell -Script "New-Item -ItemType Directory -Force -Path '$parent' | Out-Null" | Out-Null
Copy-ToVps -LocalPath $full -RemotePath $target
Write-Host "Uploaded $full -> $target" -ForegroundColor Green
