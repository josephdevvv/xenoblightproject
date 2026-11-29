<#
.SYNOPSIS
  Runs one PowerShell command on the VPS and prints its output.
  Read-only commands (Get-*, Test-*, dir, type...) may run as they are. Anything that changes or removes something on
  the server needs -Approved (pass it only after that exact command was approved).
.EXAMPLE
  .\ops\vps\Invoke-VpsCommand.ps1 -Command 'Get-Service sshd'
  .\ops\vps\Invoke-VpsCommand.ps1 -Command 'New-Item -ItemType Directory C:/Xenoblight/tmp' -Approved
#>
param([Parameter(Mandatory)][string]$Command, [switch]$Approved)
Import-Module (Join-Path $PSScriptRoot 'VpsCommon.psm1') -Force
# commands that only read: allowed without approval; any other verb needs it
$readOnly = '^\s*(Get-|Test-|Resolve-|Measure-|Select-String\b|Get-Content\b|dir\b|ls\b|type\b|cat\b|whoami\b|hostname\b|ipconfig\b)'
$chained = '[;|&]\s*(?!Select-Object|Sort-Object|Format-|Where-Object|Measure-Object|Out-String|Select-String|ConvertTo-)\w'
# (quoted text is ignored when looking for chained commands: a '|' inside a regex or a path is not a pipe)
$unquoted = $Command -replace "'[^']*'", "''" -replace '"[^"]*"', '""'
if (-not ($Command -match $readOnly -and $unquoted -notmatch $chained)) {
    Assert-VpsApproved -Approved $Approved -Action 'Run a command that may change the server' -Plan @($Command)
}
Invoke-VpsPowerShell -Script $Command
