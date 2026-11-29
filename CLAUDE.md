# Xenoblight - project instructions

## VPS access and operations (test server)

The local project in this folder is the **source of truth**. The VPS only ever receives builds and files from it;
nothing is edited on the server by hand and nothing on the server is copied back over project files
(downloads go to `ops/vps/downloads/`, git-ignored).

### Connection

- SSH host alias: **`xenoblight-test`** (Windows Server 2022, OpenSSH server, user `Administrator`).
- Settings: `ops/vps/vps.config.json` (git-ignored; template `ops/vps/vps.config.example.json`): host, port, user,
  key path, the pinned host key fingerprint, the remote root (`C:/Xenoblight`), service name, log files, releases
  kept. No script hard-codes a server.
- Authentication: the dedicated key `~/.ssh/xenoblight_test_ed25519` (passphrase-protected), loaded in the Windows
  `ssh-agent` service. The server accepts it from `C:\ProgramData\ssh\administrators_authorized_keys`.
- The alias block in `~/.ssh/config` is written by `ops/vps/Setup-SshClient.ps1`: `IdentitiesOnly`, no password /
  keyboard-interactive auth, `StrictHostKeyChecking yes`, host key pinned under `HostKeyAlias xenoblight-test`.
  Every script also forces `BatchMode=yes` (never a password prompt) and `StrictHostKeyChecking=yes`.
- Moving to another server: edit `vps.config.json` (hostName, port, user, hostKeyFingerprint read on the NEW server's
  console), run `ops/vps/Setup-SshClient.ps1`, then `ops/vps/Test-Vps.ps1`.

### Server state (2026-11-30)

- OpenSSH for Windows 8.1 server, sshd automatic; firewall rule `Xenoblight-SSH-In` (TCP 22, any address);
  default SSH shell Windows PowerShell.
- Hardened (approved 2026-11-30): public key only (password, keyboard-interactive and challenge-response off),
  `AllowUsers administrator`, `MaxAuthTries 3`, `LoginGraceTime 30`. Backups: `C:\ProgramData\ssh\sshd_config.bak-*`.
- Host key: ED25519 `SHA256:zUu6UIgOGzi/TJfywJhz8UcNimEBlHrlKuhj4Z2VEA8` (read on the console, pinned).
- RDP is the fallback way in. Nothing of the game is on the server yet (`C:/Xenoblight` does not exist).

### Secrets

- Never write passwords, private keys, tokens or other credentials into project files, scripts, commit messages or
  chat. Never read, print or copy a private key; only `.pub` files may be read.
- Claude never types a password or passphrase: the owner enters them (key passphrase in `ssh-agent`, the server
  password only on the server console / RDP).
- `Send-VpsFiles.ps1` refuses `.env*`, `.git`, `node_modules` and `vps.config.json`.

### Host keys

- A host key is trusted only when its SHA256 fingerprint equals the one the owner read on the server console
  (`server/Enable-OpenSsh.ps1` prints it). `Setup-SshClient.ps1` pins it only on an exact match and stops on a mismatch.
- A changed host key is a stop: never remove the known_hosts entry or turn off checking to get past it - ask the owner.

### Scripts (`ops/vps/`, Windows PowerShell)

| Script | What it does | Needs approval |
| --- | --- | --- |
| `Setup-SshClient.ps1` | alias in ~/.ssh/config, pin verified host key, check ssh-agent | no (local only) |
| `Test-Vps.ps1` | harmless check: computer, user, OS, uptime | no |
| `Invoke-VpsCommand.ps1 -Command` | one remote PowerShell command | yes, unless read-only (Get-/Test-/dir/type...) |
| `Send-VpsFiles.ps1` | upload a project file / folder (default `incoming/`) | yes, when it overwrites |
| `Receive-VpsFiles.ps1` | download to `ops/vps/downloads/<time>/` | no |
| `Get-VpsLogs.ps1 -Source ops/app/ssh` | ops log, configured app logs, OpenSSH event log | no |
| `Backup-Vps.ps1` | zip the current release into `backups/` (adds only) | no |
| `Deploy-Vps.ps1` | build, upload, new release, switch `current` | **yes** |
| `Rollback-Vps.ps1` | list releases / switch `current` back | **yes** to switch |
| `Restart-VpsService.ps1` | restart the configured service (`-Status` reads only) | **yes** to restart |
| `Harden-Vps.ps1` | key-only SSH, one allowed user, optional source IPs | **yes** |
| `server/Enable-OpenSsh.ps1` | one-time setup, run BY THE OWNER on the server over RDP | owner runs it |
| `server/Harden-Sshd.ps1` | the hardening itself (used by `Harden-Vps.ps1`) | - |

Scripts that change the server stop with the plan printed (exit code 2) unless `-Approved` is given.

### Approval rules for Claude

- **Ask the owner in chat and wait for an explicit yes before** any deployment, rollback, service restart,
  file overwrite or deletion on the server, SSH / firewall / user / service configuration change, installing software
  on the server, or any other remote command that changes state. Pass `-Approved` only for the exact operation that
  was approved, in that same conversation; an approval does not carry over to the next operation.
- Read-only checks (`Test-Vps.ps1`, read-only `Invoke-VpsCommand.ps1`, `Get-VpsLogs.ps1`, `Rollback-Vps.ps1` without
  `-To`/`-Approved`, `Restart-VpsService.ps1 -Status`) may run without asking.
- Remote layout: `C:/Xenoblight/{incoming,releases/<UTC time>,current (junction),backups,logs/ops.log}`.
- No game server dependencies are installed and no game is deployed yet: the first deployment needs its own approval.
- No commit or push unless the owner asks (see the project's push hold).
