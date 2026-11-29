<#
.SYNOPSIS
  ONE-TIME setup ON THE VPS (Windows Server 2022), run by the owner in an elevated PowerShell over RDP.
  - installs and starts OpenSSH Server (sshd, automatic start);
  - opens TCP <Port> in Windows Firewall (only from -AllowFrom addresses when given);
  - installs the given PUBLIC key for administrators (C:\ProgramData\ssh\administrators_authorized_keys, readable only
    by Administrators and SYSTEM) - the private key never leaves the owner's PC;
  - makes Windows PowerShell the default SSH shell;
  - prints the host key fingerprints to compare with what the PC sees.
  Password login is NOT turned off here (see Harden-Sshd.ps1, run only after key login works).
.PARAMETER PublicKey
  The full line of xenoblight_test_ed25519.pub (starts with "ssh-ed25519 ").
.PARAMETER AllowFrom
  Optional: IP addresses / ranges allowed to reach SSH (e.g. "203.0.113.7"). Default: any address (key-only login is
  enforced later by Harden-Sshd.ps1).
#>
param(
    [Parameter(Mandatory)][string]$PublicKey,
    [int]$Port = 22,
    [string[]]$AllowFrom = @()
)
$ErrorActionPreference = 'Stop'

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Run this in an elevated (Administrator) PowerShell.' }
$PublicKey = $PublicKey.Trim()
if ($PublicKey -notmatch '^ssh-ed25519 [A-Za-z0-9+/=]+( .*)?$') { throw 'PublicKey must be the ssh-ed25519 public key line (the .pub file), never the private key.' }

# 1. OpenSSH Server
$cap = Get-WindowsCapability -Online | Where-Object Name -like 'OpenSSH.Server*'
if ($cap.State -ne 'Installed') { Write-Host 'Installing OpenSSH Server...'; Add-WindowsCapability -Online -Name $cap.Name | Out-Null }
Set-Service sshd -StartupType Automatic
Start-Service sshd   # first start generates the host keys

# 2. Firewall
Get-NetFirewallRule -Name 'Xenoblight-SSH-In' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
$remote = if ($AllowFrom.Count) { $AllowFrom } else { 'Any' }
New-NetFirewallRule -Name 'Xenoblight-SSH-In' -DisplayName 'Xenoblight SSH (TCP)' -Direction Inbound -Protocol TCP -LocalPort $Port -RemoteAddress $remote -Action Allow -Profile Any | Out-Null
# the capability's own rule (any address) is turned off so only the rule above applies
Get-NetFirewallRule -Name 'OpenSSH-Server-In-TCP' -ErrorAction SilentlyContinue | Disable-NetFirewallRule

# 3. The administrator key file: only Administrators and SYSTEM may read it (sshd ignores it otherwise)
$keys = 'C:\ProgramData\ssh\administrators_authorized_keys'
$current = if (Test-Path $keys) { @(Get-Content $keys) } else { @() }
if ($current -notcontains $PublicKey) { Add-Content -Path $keys -Value $PublicKey -Encoding Ascii }
icacls.exe $keys /inheritance:r /grant 'Administrators:F' /grant 'SYSTEM:F' | Out-Null

# 4. Default shell: Windows PowerShell
New-ItemProperty -Path 'HKLM:\SOFTWARE\OpenSSH' -Name DefaultShell -Value 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe' -PropertyType String -Force | Out-Null

Restart-Service sshd
Write-Host ''
Write-Host "sshd: $((Get-Service sshd).Status), port $Port, firewall from: $($remote -join ', ')" -ForegroundColor Green
Write-Host 'Host key fingerprints (copy the ED25519 one into vps.config.json -> hostKeyFingerprint):' -ForegroundColor Green
Get-ChildItem 'C:\ProgramData\ssh\ssh_host_*_key.pub' | ForEach-Object { & 'C:\Windows\System32\OpenSSH\ssh-keygen.exe' -lf $_.FullName }
