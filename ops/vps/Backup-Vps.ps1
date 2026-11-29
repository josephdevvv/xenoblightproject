<#
.SYNOPSIS
  Zips the current release on the VPS into <remoteRoot>/backups/<timestamp>.zip (adds a file, removes nothing).
  -Download also copies the zip to ops/vps/downloads/. Nothing to back up yet = says so and does nothing.
#>
param([switch]$Download, [switch]$Quiet)
Import-Module (Join-Path $PSScriptRoot 'VpsCommon.psm1') -Force
$remote = ConvertTo-RemotePath
$stamp = Get-VpsTimestamp
$result = Invoke-VpsPowerShell -Script @"
`$root = '$remote'
if (-not (Test-Path "`$root/current")) { 'NONE'; return }
New-Item -ItemType Directory -Force -Path "`$root/backups","`$root/logs" | Out-Null
`$zip = "`$root/backups/$stamp.zip"
Compress-Archive -Path "`$root/current/*" -DestinationPath `$zip
Add-Content "`$root/logs/ops.log" "`$((Get-Date).ToString('o')) backup $stamp"
`$zip
"@
if ($result -eq 'NONE') { if (-not $Quiet) { Write-Host 'No current release on the server yet - nothing to back up.' }; return }
Write-Host "Backup: $result" -ForegroundColor Green
if ($Download) { & (Join-Path $PSScriptRoot 'Receive-VpsFiles.ps1') -RemotePath "backups/$stamp.zip" }
