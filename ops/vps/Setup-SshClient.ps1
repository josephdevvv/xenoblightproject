<#
.SYNOPSIS
  Sets up this PC's SSH client for the Xenoblight VPS from ops/vps/vps.config.json:
  - writes (or replaces) the managed "Host <alias>" block in ~/.ssh/config;
  - pins the server's host key in ~/.ssh/known_hosts under the alias, ONLY when its SHA256 fingerprint equals
    hostKeyFingerprint in vps.config.json (read it on the server console, never from the network alone);
  - checks that ssh-agent runs and holds the dedicated key.
  Safe to run again (after a migration: edit vps.config.json, run this). Changes nothing on the server.
.PARAMETER SkipHostKey
  Only write the ~/.ssh/config block (the server's SSH port is not reachable yet).
#>
param([switch]$SkipHostKey)

Import-Module (Join-Path $PSScriptRoot 'VpsCommon.psm1') -Force
$c = Get-VpsConfig
$sshDir = Join-Path $env:USERPROFILE '.ssh'
if (-not (Test-Path $sshDir)) { New-Item -ItemType Directory -Path $sshDir | Out-Null }
$configFile = Join-Path $sshDir 'config'
$knownHosts = Join-Path $sshDir 'known_hosts'

# ---- ~/.ssh/config: one managed block per alias, between markers (anything else in the file is left alone)
$begin = "# >>> $($c.alias) (managed by Xenoblight ops/vps/Setup-SshClient.ps1)"
$end = "# <<< $($c.alias)"
$block = @(
    $begin,
    "Host $($c.alias)",
    "    HostName $($c.hostName)",
    "    Port $($c.port)",
    "    User $($c.user)",
    "    IdentityFile $($c.identityFile)",
    '    IdentitiesOnly yes',
    '    PubkeyAuthentication yes',
    '    PasswordAuthentication no',
    '    KbdInteractiveAuthentication no',
    '    StrictHostKeyChecking yes',
    "    HostKeyAlias $($c.alias)",
    '    ForwardAgent no',
    '    ForwardX11 no',
    '    ServerAliveInterval 30',
    '    ServerAliveCountMax 3',
    $end
) -join "`r`n"
$existing = if (Test-Path $configFile) { Get-Content $configFile -Raw } else { '' }
if ($null -eq $existing) { $existing = '' }
$pattern = '(?s)' + [regex]::Escape($begin) + '.*?' + [regex]::Escape($end) + '\r?\n?'
$rest = [regex]::Replace($existing, $pattern, '').TrimEnd()
$newConfig = (($rest, $block) | Where-Object { $_ }) -join "`r`n`r`n"
[IO.File]::WriteAllText($configFile, $newConfig + "`r`n", (New-Object Text.UTF8Encoding($false)))
Write-Host "~/.ssh/config: Host $($c.alias) -> $($c.user)@$($c.hostName):$($c.port)" -ForegroundColor Green

# ---- host key: verified against the fingerprint read on the server, then pinned under the alias
if (-not $SkipHostKey) {
    if (-not $c.hostKeyFingerprint -or $c.hostKeyFingerprint -notmatch '^SHA256:[A-Za-z0-9+/]{43}$') {
        throw "vps.config.json: set hostKeyFingerprint (SHA256:...) to the ED25519 fingerprint printed on the server console first."
    }
    $scan = & ssh-keyscan.exe -p $c.port -T 10 -t ed25519 $c.hostName 2>$null | Where-Object { $_ -and -not $_.StartsWith('#') }
    if (-not $scan) { throw "No host key from $($c.hostName):$($c.port) - is sshd running and the port open?" }
    $line = @($scan)[0]
    $parts = $line -split ' '
    $tmp = [IO.Path]::GetTempFileName()
    try {
        Set-Content -Path $tmp -Value ("$($parts[1]) $($parts[2])") -Encoding Ascii
        $seen = ((& ssh-keygen.exe -lf $tmp -E sha256) -split ' ')[1]
    } finally { Remove-Item $tmp -Force }
    if ($seen -ne $c.hostKeyFingerprint) {
        throw "HOST KEY MISMATCH: the server offers $seen, the console showed $($c.hostKeyFingerprint). Nothing was pinned. Do not connect until this is explained."
    }
    $entry = "$($c.alias) $($parts[1]) $($parts[2])"
    $lines = if (Test-Path $knownHosts) { @(Get-Content $knownHosts | Where-Object { $_ -and -not $_.StartsWith("$($c.alias) ") }) } else { @() }
    [IO.File]::WriteAllLines($knownHosts, [string[]]($lines + $entry), (New-Object Text.UTF8Encoding($false)))
    Write-Host "known_hosts: pinned $($parts[1]) $seen for $($c.alias)" -ForegroundColor Green
}

# ---- ssh-agent and the dedicated key (checks only: the passphrase is typed by the owner, never stored)
$agent = Get-Service ssh-agent -ErrorAction SilentlyContinue
if (-not $agent -or $agent.Status -ne 'Running') {
    Write-Host 'ssh-agent is not running. In an ADMIN PowerShell: Set-Service ssh-agent -StartupType Automatic; Start-Service ssh-agent' -ForegroundColor Yellow
} else {
    $keyPath = $c.identityFile -replace '^~', $env:USERPROFILE
    if (-not (Test-Path "$keyPath.pub")) {
        Write-Host "Key $keyPath not found. Create it: ssh-keygen -t ed25519 -a 100 -f `"$keyPath`" -C xenoblight-test" -ForegroundColor Yellow
    } else {
        $want = ((& ssh-keygen.exe -lf "$keyPath.pub") -split ' ')[1]
        $loaded = & ssh-add.exe -l 2>$null
        if ($loaded -match [regex]::Escape($want)) { Write-Host "ssh-agent holds the key ($want)" -ForegroundColor Green }
        else { Write-Host "ssh-agent does not hold the key yet. Run: ssh-add `"$keyPath`"" -ForegroundColor Yellow }
    }
}
