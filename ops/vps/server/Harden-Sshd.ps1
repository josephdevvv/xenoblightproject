<#
.SYNOPSIS
  ON THE VPS: restricts SSH once key login is confirmed to work. Run in an elevated PowerShell (over RDP, or through
  ops/vps/Harden-Vps.ps1 -Approved, which sends this script over SSH).
  - key authentication only: no passwords, no keyboard-interactive, no empty passwords;
  - only -AllowUser may log in (default administrator); MaxAuthTries 3, LoginGraceTime 30;
  - optional: SSH reachable only from -AllowFrom addresses (Windows Firewall).
  sshd_config is backed up first and checked with "sshd -t"; a bad config is rolled back before sshd restarts.
  RDP is not touched, so the console stays available if anything goes wrong.
#>
param(
    [string]$AllowUser = 'administrator',
    [string[]]$AllowFrom = @()
)
$ErrorActionPreference = 'Stop'
$cfg = 'C:\ProgramData\ssh\sshd_config'
$sshd = 'C:\Windows\System32\OpenSSH\sshd.exe'
if ($AllowUser -notmatch '^[A-Za-z0-9._-]+$') { throw "Invalid user name: $AllowUser" }
if (-not (Test-Path 'C:\ProgramData\ssh\administrators_authorized_keys')) { throw 'No administrators_authorized_keys: install the key first (Enable-OpenSsh.ps1), or this would lock key login out too.' }

$backup = "$cfg.bak-$((Get-Date).ToString('yyyyMMdd-HHmmss'))"
Copy-Item $cfg $backup

$settings = [ordered]@{
    PubkeyAuthentication = 'yes'
    PasswordAuthentication = 'no'
    KbdInteractiveAuthentication = 'no'
    # OpenSSH for Windows 8.1 (Server 2022) turns keyboard-interactive off with this one (newer: an alias of the above)
    ChallengeResponseAuthentication = 'no'
    PermitEmptyPasswords = 'no'
    MaxAuthTries = '3'
    LoginGraceTime = '30'
    AllowUsers = $AllowUser
}
$lines = [Collections.Generic.List[string]](Get-Content $cfg)
# settings must come before the first "Match" block to apply to everyone
$matchAt = $lines.FindIndex([Predicate[string]] { param($l) $l -match '^\s*Match\s' })
if ($matchAt -lt 0) { $matchAt = $lines.Count }
foreach ($key in $settings.Keys) {
    for ($i = 0; $i -lt $matchAt; $i++) {
        if ($lines[$i] -match "^\s*#?\s*$key\s") { $lines.RemoveAt($i); $i--; $matchAt-- }
    }
}
$insert = @('# --- Xenoblight hardening ---') + ($settings.Keys | ForEach-Object { "$_ $($settings[$_])" })
$lines.InsertRange($matchAt, [string[]]$insert)
Set-Content -Path $cfg -Value $lines -Encoding Ascii

& $sshd -t
if ($LASTEXITCODE -ne 0) {
    Copy-Item $backup $cfg -Force
    throw "sshd -t rejected the new config: restored $backup, sshd not restarted."
}

if ($AllowFrom.Count) { Set-NetFirewallRule -Name 'Xenoblight-SSH-In' -RemoteAddress $AllowFrom }
Restart-Service sshd
# (plain output, not Write-Host: over SSH Write-Host arrives as CLIXML noise)
"sshd hardened (backup: $backup). Key-only login for $AllowUser; firewall from: $(if ($AllowFrom.Count) { $AllowFrom -join ', ' } else { 'unchanged' })"
