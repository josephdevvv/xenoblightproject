<#
.SYNOPSIS
  Restarts the game's Windows service on the VPS (vps.config.json "serviceName"; none yet = nothing to restart).
  Requires -Approved. -Status only shows its state (reads only).
#>
param([switch]$Status, [switch]$Approved)
Import-Module (Join-Path $PSScriptRoot 'VpsCommon.psm1') -Force
$c = Get-VpsConfig
if (-not $c.serviceName) { Write-Host 'No serviceName configured in vps.config.json yet - there is no game service on the server.'; return }
if ($c.serviceName -notmatch '^[A-Za-z0-9._-]+$') { throw "Bad serviceName: $($c.serviceName)" }
$remote = ConvertTo-RemotePath
if ($Status) { Invoke-VpsPowerShell -Script "Get-Service '$($c.serviceName)' | Format-List Name, Status, StartType | Out-String"; return }
Assert-VpsApproved -Approved $Approved -Action "Restart service $($c.serviceName) on $($c.alias)" -Plan @("Restart-Service $($c.serviceName)")
Invoke-VpsPowerShell -Script @"
Restart-Service '$($c.serviceName)'
New-Item -ItemType Directory -Force -Path '$remote/logs' | Out-Null
Add-Content '$remote/logs/ops.log' "`$((Get-Date).ToString('o')) restart $($c.serviceName)"
(Get-Service '$($c.serviceName)').Status
"@
