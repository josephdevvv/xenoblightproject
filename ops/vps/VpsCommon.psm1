# Shared helpers for the Xenoblight VPS scripts (ops/vps). Windows PowerShell 5.1 compatible.
#
# - Settings come from ops/vps/vps.config.json (git-ignored; template: vps.config.example.json). Moving to another server
#   = edit that file and run Setup-SshClient.ps1 again; no script hard-codes a host.
# - Every connection goes through the SSH host alias (default "xenoblight-test" in ~/.ssh/config): key authentication
#   from ssh-agent only, BatchMode (never a password prompt), strict host key checking.
# - Nothing here stores or prints a password or a private key.
# - Scripts that change the server refuse to act without -Approved (they print what they would do instead).

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$script:VpsDir = $PSScriptRoot
$script:ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path

function Get-VpsProjectRoot { $script:ProjectRoot }

function Get-VpsConfig {
    $file = Join-Path $script:VpsDir 'vps.config.json'
    if (-not (Test-Path $file)) {
        throw "Missing $file - copy vps.config.example.json to vps.config.json and fill it in."
    }
    $c = Get-Content $file -Raw | ConvertFrom-Json
    foreach ($k in 'alias', 'hostName', 'port', 'user', 'identityFile', 'remoteRoot') {
        if (-not $c.$k) { throw "vps.config.json: '$k' is empty" }
    }
    if ($c.alias -notmatch '^[A-Za-z0-9._-]+$') { throw "vps.config.json: alias '$($c.alias)' must be letters, digits, '.', '_' or '-'" }
    if ($c.remoteRoot -notmatch '^[A-Za-z]:[\\/][A-Za-z0-9 ._\\/-]*$') { throw "vps.config.json: remoteRoot must be an absolute Windows path such as C:/Xenoblight" }
    $c
}

# Options added to every ssh / scp call: never ask for a password, never accept an unknown or changed host key.
$script:SafeOptions = @('-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=15')

function Invoke-VpsSsh {
    <# Runs ssh with the alias and the safe options. Returns ssh's output; throws on a non-zero exit. #>
    param([Parameter(Mandatory)][string[]]$Arguments, [switch]$AllowFailure)
    $c = Get-VpsConfig
    $out = & ssh.exe @script:SafeOptions $c.alias @Arguments
    $code = $LASTEXITCODE
    if ($code -ne 0 -and -not $AllowFailure) { throw "ssh to '$($c.alias)' failed (exit $code)" }
    $out
}

function Invoke-VpsPowerShell {
    <#
    Runs a PowerShell script block's text on the server (Windows PowerShell, -EncodedCommand: no quoting problems).
    Output comes back as text lines. Use only through the scripts in ops/vps, which apply the approval rules.
    #>
    param([Parameter(Mandatory)][string]$Script)
    # exit 0 unless the script throws: powershell.exe otherwise exits 1 whenever the LAST command set $? to false,
    # even a harmless one (e.g. Get-ChildItem -ErrorAction SilentlyContinue on a folder that does not exist yet)
    $wrapped = "`$ErrorActionPreference = 'Stop'; `$ProgressPreference = 'SilentlyContinue'`n" +
        "try {`n$Script`n} catch { [Console]::Error.WriteLine(`$_.ToString()); exit 1 }`nexit 0`n"
    $bytes = [Text.Encoding]::Unicode.GetBytes($wrapped)
    $encoded = [Convert]::ToBase64String($bytes)
    Invoke-VpsSsh -Arguments @('powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', $encoded)
}

function ConvertTo-RemotePath {
    <# A path under remoteRoot, with forward slashes (what scp on Windows OpenSSH accepts). #>
    param([string]$Relative = '')
    $root = (Get-VpsConfig).remoteRoot.TrimEnd('/', '\') -replace '\\', '/'
    if (-not $Relative) { return $root }
    if ($Relative -match '(^|[\\/])\.\.([\\/]|$)') { throw "Remote path may not contain '..': $Relative" }
    "$root/" + ($Relative.TrimStart('/', '\') -replace '\\', '/')
}

function Copy-ToVps {
    param([Parameter(Mandatory)][string]$LocalPath, [Parameter(Mandatory)][string]$RemotePath)
    $c = Get-VpsConfig
    if (-not (Test-Path $LocalPath)) { throw "Not found: $LocalPath" }
    $recurse = if ((Get-Item $LocalPath).PSIsContainer) { @('-r') } else { @() }
    & scp.exe @script:SafeOptions @recurse '-q' $LocalPath "$($c.alias):$RemotePath"
    if ($LASTEXITCODE -ne 0) { throw "scp upload failed (exit $LASTEXITCODE)" }
}

function Copy-FromVps {
    param([Parameter(Mandatory)][string]$RemotePath, [Parameter(Mandatory)][string]$LocalPath)
    $c = Get-VpsConfig
    & scp.exe @script:SafeOptions '-r' '-q' "$($c.alias):$RemotePath" $LocalPath
    if ($LASTEXITCODE -ne 0) { throw "scp download failed (exit $LASTEXITCODE)" }
}

function Assert-VpsApproved {
    <#
    The approval gate of every script that changes the server. Without -Approved it prints the plan and stops (exit 2):
    run it again with -Approved only after the project owner has approved that exact operation.
    #>
    param([Parameter(Mandatory)][bool]$Approved, [Parameter(Mandatory)][string]$Action, [string[]]$Plan = @())
    if ($Approved) { Write-Host "Approved: $Action" -ForegroundColor Yellow; return }
    Write-Host "APPROVAL REQUIRED - $Action" -ForegroundColor Yellow
    foreach ($line in $Plan) { Write-Host "  - $line" }
    Write-Host 'Nothing was changed. Run again with -Approved once this operation is approved.' -ForegroundColor Yellow
    exit 2
}

function Get-VpsTimestamp { (Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss') }

Export-ModuleMember -Function Get-VpsProjectRoot, Get-VpsConfig, Invoke-VpsSsh, Invoke-VpsPowerShell, ConvertTo-RemotePath, Copy-ToVps, Copy-FromVps, Assert-VpsApproved, Get-VpsTimestamp
