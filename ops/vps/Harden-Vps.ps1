<#
.SYNOPSIS
  Applies server/Harden-Sshd.ps1 on the VPS over SSH (key-only login, one allowed user, optional source-IP limit).
  Changes the server's SSH configuration: requires -Approved. Run it only after Test-Vps.ps1 succeeds with the key.
.EXAMPLE
  .\ops\vps\Harden-Vps.ps1                                  # shows the plan, changes nothing
  .\ops\vps\Harden-Vps.ps1 -AllowFrom 203.0.113.7 -Approved
#>
param([string[]]$AllowFrom = @(), [string]$AllowUser = '', [switch]$Approved)
Import-Module (Join-Path $PSScriptRoot 'VpsCommon.psm1') -Force
$c = Get-VpsConfig
if (-not $AllowUser) { $AllowUser = $c.user.ToLowerInvariant() }
foreach ($a in $AllowFrom) { if ($a -notmatch '^[0-9a-fA-F.:/]+$') { throw "Not an IP address or range: $a" } }
Assert-VpsApproved -Approved $Approved -Action "Harden SSH on $($c.alias)" -Plan @(
    'back up C:\ProgramData\ssh\sshd_config',
    'PasswordAuthentication no, KbdInteractiveAuthentication no, ChallengeResponseAuthentication no, PubkeyAuthentication yes, MaxAuthTries 3, LoginGraceTime 30',
    "AllowUsers $AllowUser",
    $(if ($AllowFrom.Count) { "firewall: SSH only from $($AllowFrom -join ', ')" } else { 'firewall: unchanged' }),
    'check with sshd -t (restore the backup if rejected), restart sshd'
)
$body = Get-Content (Join-Path $PSScriptRoot 'server\Harden-Sshd.ps1') -Raw
$list = ($AllowFrom | ForEach-Object { "'$_'" }) -join ','
$call = "& { $body } -AllowUser '$AllowUser'" + $(if ($AllowFrom.Count) { " -AllowFrom @($list)" } else { '' })
Invoke-VpsPowerShell -Script $call
Write-Host 'Checking that key login still works...'
& (Join-Path $PSScriptRoot 'Test-Vps.ps1')
