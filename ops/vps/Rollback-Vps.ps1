<#
.SYNOPSIS
  Points <remoteRoot>/current back at an earlier release (default: the one before the current one). Without -To and
  -Approved it lists the releases. Switching needs -Approved. No release is deleted.
.EXAMPLE
  .\ops\vps\Rollback-Vps.ps1                       # list releases
  .\ops\vps\Rollback-Vps.ps1 -Approved             # back to the previous release
  .\ops\vps\Rollback-Vps.ps1 -To 20261201-101500 -Approved
#>
param([string]$To = '', [switch]$Approved)
Import-Module (Join-Path $PSScriptRoot 'VpsCommon.psm1') -Force
$remote = ConvertTo-RemotePath
if ($To -and $To -notmatch '^\d{8}-\d{6}$') { throw "Release names look like 20261201-101500: $To" }
$state = Invoke-VpsPowerShell -Script @"
`$root = '$remote'
`$cur = if (Test-Path "`$root/current") { Split-Path (Get-Item "`$root/current").Target -Leaf } else { '' }
"current=`$cur"
Get-ChildItem "`$root/releases" -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | ForEach-Object { "release=`$(`$_.Name)" }
"@
$current = (($state | Where-Object { $_ -like 'current=*' }) -replace '^current=', '')
$releases = @($state | Where-Object { $_ -like 'release=*' } | ForEach-Object { $_ -replace '^release=', '' })
Write-Host "Current: $(if ($current) { $current } else { '(none)' })"
$releases | ForEach-Object { Write-Host "  $_$(if ($_ -eq $current) { '  <- current' })" }
if (-not $To) {
    $i = [Array]::IndexOf($releases, $current)
    if ($i -lt 0 -or $i + 1 -ge $releases.Count) { Write-Host 'No earlier release to roll back to.'; return }
    $To = $releases[$i + 1]
}
if ($releases -notcontains $To) { throw "No release $To on the server." }
if ($To -eq $current) { Write-Host "$To is already current."; return }
Assert-VpsApproved -Approved $Approved -Action "ROLLBACK $current -> $To" -Plan @("point $remote/current at releases/$To", 'restart the service (if one is configured) with Restart-VpsService.ps1 afterwards')
Invoke-VpsPowerShell -Script @"
`$root = '$remote'
cmd /c rmdir "`$(("`$root/current") -replace '/', '\')" | Out-Null
New-Item -ItemType Junction -Path "`$root/current" -Target "`$root/releases/$To" | Out-Null
Add-Content "`$root/logs/ops.log" "`$((Get-Date).ToString('o')) rollback $current -> $To"
"current -> $To"
"@
