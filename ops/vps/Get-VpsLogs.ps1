<#
.SYNOPSIS
  Shows logs from the VPS (reads only):
  -Source ops   : <remoteRoot>/logs/ops.log (deploys, backups, rollbacks, restarts) - default
  -Source app   : the files listed in vps.config.json "logFiles" (paths under remoteRoot or absolute)
  -Source ssh   : the OpenSSH server event log (logins, refused keys)
.EXAMPLE
  .\ops\vps\Get-VpsLogs.ps1 -Source ssh -Lines 30
#>
param([ValidateSet('ops', 'app', 'ssh')][string]$Source = 'ops', [ValidateRange(1, 5000)][int]$Lines = 50)
Import-Module (Join-Path $PSScriptRoot 'VpsCommon.psm1') -Force
$c = Get-VpsConfig
$remote = ConvertTo-RemotePath
switch ($Source) {
    'ops' { Invoke-VpsPowerShell -Script "if (Test-Path '$remote/logs/ops.log') { Get-Content '$remote/logs/ops.log' -Tail $Lines } else { '(no ops.log yet)' }" }
    'ssh' { Invoke-VpsPowerShell -Script "Get-WinEvent -LogName 'OpenSSH/Operational' -MaxEvents $Lines | Sort-Object TimeCreated | ForEach-Object { '{0:u} {1}' -f `$_.TimeCreated, (`$_.Message -replace '\s+', ' ') }" }
    'app' {
        if (-not $c.logFiles -or @($c.logFiles).Count -eq 0) { Write-Host 'No logFiles configured in vps.config.json yet.'; return }
        foreach ($f in @($c.logFiles)) {
            $path = if ($f -match '^[A-Za-z]:') { $f -replace '\\', '/' } else { ConvertTo-RemotePath $f }
            if ($path -match "'") { throw "Bad log path: $f" }
            Write-Host "==> $path" -ForegroundColor Cyan
            Invoke-VpsPowerShell -Script "if (Test-Path '$path') { Get-Content '$path' -Tail $Lines } else { '(missing)' }"
        }
    }
}
