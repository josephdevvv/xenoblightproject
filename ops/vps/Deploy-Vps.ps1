<#
.SYNOPSIS
  Deploys the game build to the VPS as a new release. Requires -Approved (without it: prints the plan only).
  1. builds locally (npm run build -> dist/; -SkipBuild uses the existing dist/), writes dist/release.json
     (git commit, whether the tree had uncommitted changes, time);
  2. uploads dist as one zip to <remoteRoot>/incoming/;
  3. on the server: backs up the current release (Backup-Vps), expands the zip to releases/<timestamp>, points the
     "current" junction at it, keeps the newest keepReleases releases, logs to logs/ops.log.
  It does not install or configure a web server or any other dependency. Roll back with Rollback-Vps.ps1.
#>
param([switch]$SkipBuild, [switch]$Approved)
Import-Module (Join-Path $PSScriptRoot 'VpsCommon.psm1') -Force
$c = Get-VpsConfig
$root = Get-VpsProjectRoot
$stamp = Get-VpsTimestamp
$remote = ConvertTo-RemotePath
$keep = [Math]::Max(2, [int]$c.keepReleases)
Assert-VpsApproved -Approved $Approved -Action "DEPLOY release $stamp to $($c.alias)" -Plan @(
    $(if ($SkipBuild) { 'use the existing dist/' } else { 'npm run build (local)' }),
    "upload dist as $remote/incoming/release-$stamp.zip",
    "back up the current release to $remote/backups/",
    "expand to $remote/releases/$stamp and switch $remote/current to it",
    "keep the newest $keep releases"
)

Push-Location $root
try {
    if (-not $SkipBuild) { npm run build; if ($LASTEXITCODE -ne 0) { throw 'Build failed - nothing deployed.' } }
    if (-not (Test-Path 'dist\index.html')) { throw 'dist/index.html missing - build first.' }
    $commit = (git rev-parse --short HEAD 2>$null)
    $dirty = [bool](git status --porcelain 2>$null)
    @{ release = $stamp; commit = $commit; uncommittedChanges = $dirty; builtAt = (Get-Date).ToString('o') } | ConvertTo-Json | Set-Content 'dist\release.json' -Encoding UTF8
    $zip = Join-Path $env:TEMP "xenoblight-release-$stamp.zip"
    Compress-Archive -Path 'dist\*' -DestinationPath $zip -Force
} finally { Pop-Location }

try {
    Invoke-VpsPowerShell -Script "New-Item -ItemType Directory -Force -Path '$remote/incoming','$remote/releases','$remote/backups','$remote/logs' | Out-Null" | Out-Null
    Copy-ToVps -LocalPath $zip -RemotePath "$remote/incoming/release-$stamp.zip"
} finally { Remove-Item $zip -Force -ErrorAction SilentlyContinue }

& (Join-Path $PSScriptRoot 'Backup-Vps.ps1') -Quiet
Invoke-VpsPowerShell -Script @"
`$root = '$remote'; `$stamp = '$stamp'; `$keep = $keep
`$dest = "`$root/releases/`$stamp"
Expand-Archive -Path "`$root/incoming/release-`$stamp.zip" -DestinationPath `$dest
Remove-Item "`$root/incoming/release-`$stamp.zip"
if (Test-Path "`$root/current") { cmd /c rmdir "`$(("`$root/current") -replace '/', '\')" | Out-Null }
New-Item -ItemType Junction -Path "`$root/current" -Target `$dest | Out-Null
Get-ChildItem "`$root/releases" -Directory | Sort-Object Name -Descending | Select-Object -Skip `$keep | Remove-Item -Recurse -Force
Add-Content "`$root/logs/ops.log" "`$((Get-Date).ToString('o')) deploy `$stamp"
"current -> `$dest"
"@
Write-Host "Deployed release $stamp" -ForegroundColor Green
