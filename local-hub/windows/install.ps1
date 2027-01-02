# Installs the TableOS Local Hub for the person who runs it. No administrator is needed.
param([switch]$Quiet, [string]$Folder = (Join-Path $env:LOCALAPPDATA 'TableOS Local Hub'), [switch]$NoStart, [switch]$NoShortcuts)
$ErrorActionPreference = 'Stop'
$env:TABLEOS_HUB_DATA = Join-Path $Folder 'data'
$source = $PSScriptRoot
$app = Join-Path $Folder 'app'
$launcher = Join-Path $app 'TableOS Local Hub.cmd'

function Ask([string]$Question) {
  if ($Quiet) { return $false }
  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.MessageBox]::Show($Question, 'TableOS Local Hub', 'YesNo', 'Question') -eq 'Yes'
}
function Say([string]$Text) {
  if ($Quiet) { Write-Output $Text; return }
  Add-Type -AssemblyName System.Windows.Forms
  [void][System.Windows.Forms.MessageBox]::Show($Text, 'TableOS Local Hub')
}

try {
  if (-not [Environment]::Is64BitOperatingSystem) { throw 'The Local Hub needs 64-bit Windows 10 or 11.' }
  foreach ($line in Get-Content (Join-Path $source 'files.sha256')) {
    $hash, $name = $line -split '  ', 2
    if ((Get-FileHash (Join-Path $source $name) -Algorithm SHA256).Hash -ne $hash) { throw "The setup file is damaged ($name). Download it again." }
  }

  # An update keeps the data folder. The Hub finishes what it is writing before its program is replaced.
  if (Test-Path $launcher) {
    & (Join-Path $app 'node.exe') (Join-Path $app 'hub.cjs') stop | Out-Null
    for ($i = 0; $i -lt 40; $i++) {
      $busy = Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.ExecutablePath -eq (Join-Path $app 'node.exe') }
      if (-not $busy) { break }
      Start-Sleep -Milliseconds 500
    }
    if ($busy) { throw 'The Local Hub is still running. Stop it on its page, then run the setup again.' }
  }

  New-Item -ItemType Directory -Force -Path $app | Out-Null
  foreach ($name in 'node.exe', 'hub.cjs', 'TableOS Local Hub.cmd', 'uninstall.ps1', 'README.txt', 'LICENSE-node.txt') { Copy-Item -Force (Join-Path $source $name) $app }

  if (-not $NoShortcuts) {
    $shell = New-Object -ComObject WScript.Shell
    $menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'TableOS Local Hub'
    New-Item -ItemType Directory -Force -Path $menu | Out-Null
    $entries = @(
      @('TableOS Local Hub', $launcher, 'open'),
      @('Restart the Local Hub', $launcher, 'restart'),
      @('Stop the Local Hub', $launcher, 'stop'),
      @('Uninstall the Local Hub', 'powershell.exe', "-NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $app 'uninstall.ps1')`"")
    )
    foreach ($entry in $entries) {
      $link = $shell.CreateShortcut((Join-Path $menu "$($entry[0]).lnk"))
      $link.TargetPath = $entry[1]; $link.Arguments = $entry[2]; $link.WorkingDirectory = $app; $link.WindowStyle = 7
      $link.Save()
    }
    if (Ask 'Start the Local Hub by itself whenever you sign in to Windows?') {
      $startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'TableOS Local Hub.vbs'
      Set-Content -Path $startup -Encoding Unicode -Value "CreateObject(""WScript.Shell"").Run """"""$launcher"""" start"", 0, False"
    }
  }

  # One rule, for this program, on private networks only. Windows asks for an administrator, and "No" is a fine answer: Windows then asks by itself later.
  if (Ask "Let phones, tills and kitchen screens in your own network reach the Hub?`n`nThis adds one Windows firewall rule for this program, on private networks only. Windows asks for an administrator.") {
    $rule = "Remove-NetFirewallRule -DisplayName 'TableOS Local Hub' -ErrorAction SilentlyContinue; New-NetFirewallRule -DisplayName 'TableOS Local Hub' -Direction Inbound -Action Allow -Program '$((Join-Path $app 'node.exe') -replace "'", "''")' -Protocol TCP -LocalPort 7443 -Profile Private,Domain -RemoteAddress LocalSubnet | Out-Null"
    try { Start-Process powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile', '-EncodedCommand', ([Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($rule))) } catch { Say 'The firewall was not changed. If Windows asks later, allow private networks.' }
  }

  if (-not $NoStart) { & $launcher open }
  if ($Quiet) { Write-Output "Installed in $app" }
  exit 0
} catch {
  Say "The Local Hub was not installed.`n`n$($_.Exception.Message)"
  exit 1
}
