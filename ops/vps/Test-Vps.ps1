<#
.SYNOPSIS
  Harmless connection check: logs in with the key (alias from vps.config.json) and prints the computer name, the user,
  the OS and the uptime. Reads only; changes nothing.
#>
Import-Module (Join-Path $PSScriptRoot 'VpsCommon.psm1') -Force
$c = Get-VpsConfig
Write-Host "Connecting to $($c.alias) ($($c.user)@$($c.hostName):$($c.port)) with key authentication..."
Invoke-VpsPowerShell -Script @'
$os = Get-CimInstance Win32_OperatingSystem
"computer : $env:COMPUTERNAME"
"user     : $(whoami)"
"os       : $($os.Caption) $($os.Version)"
"uptime   : $([int]((Get-Date) - $os.LastBootUpTime).TotalHours) h"
'@
