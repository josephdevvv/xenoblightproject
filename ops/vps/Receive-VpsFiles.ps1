<#
.SYNOPSIS
  Downloads a file or folder from the VPS (a path under remoteRoot) into ops/vps/downloads/<timestamp>/ - never over
  the project's own files (the local project stays the source of truth). Reads only on the server.
.EXAMPLE
  .\ops\vps\Receive-VpsFiles.ps1 -RemotePath logs/ops.log
#>
param([Parameter(Mandatory)][string]$RemotePath)
Import-Module (Join-Path $PSScriptRoot 'VpsCommon.psm1') -Force
$source = ConvertTo-RemotePath $RemotePath
$dest = Join-Path $PSScriptRoot ("downloads\" + (Get-VpsTimestamp))
New-Item -ItemType Directory -Force -Path $dest | Out-Null
Copy-FromVps -RemotePath $source -LocalPath $dest
Write-Host "Downloaded $source -> $dest" -ForegroundColor Green
