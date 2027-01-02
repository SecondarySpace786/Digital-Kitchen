# Installs or updates the TableOS Local Hub for the person who runs it. No administrator is needed.
param([switch]$Quiet, [string]$Folder = "$env:LOCALAPPDATA\TableOS Local Hub", [switch]$NoStart, [switch]$NoShortcuts)
$ErrorActionPreference = 'Stop'
# Started from PowerShell 7, this would look for its commands in modules that Windows PowerShell cannot load.
$env:PSModulePath = "$PSHOME\Modules"
$env:TABLEOS_HUB_DATA = Join-Path $Folder 'data'
$source = $PSScriptRoot
$app = Join-Path $Folder 'app'
$next = Join-Path $Folder 'app.new'
$before = Join-Path $Folder 'app.old'
$launcher = Join-Path $app 'TableOS Local Hub.cmd'
$node = Join-Path $app 'node.exe'
$hub = Join-Path $app 'hub.cjs'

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
function Get-HubProcess { Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.ExecutablePath -eq $node } }
function Invoke-Hub([string]$Command) {
  # The Hub writes its problems to the error stream, which must not end this script.
  $ErrorActionPreference = 'Continue'
  (& $node --no-warnings $hub $Command 2>$null | Out-String).Trim()
}
function Stop-Hub {
  [void](Invoke-Hub 'stop')
  for ($i = 0; $i -lt 40 -and (Get-HubProcess); $i++) { Start-Sleep -Milliseconds 500 }
  # Every entry is on the disk before it is confirmed, so a Hub that no longer listens can be ended safely.
  Get-HubProcess | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 500
  if (Get-HubProcess) { throw 'The Local Hub is still running. Stop it on its page, then run the setup again.' }
}
function Move-Folder([string]$From, [string]$To) {
  # A virus scanner may hold a new file for a moment.
  for ($i = 1; ; $i++) { try { [IO.Directory]::Move($From, $To); return } catch { if ($i -ge 20) { throw }; Start-Sleep -Milliseconds 500 } }
}

$wasRunning = $false
try {
  if (-not [Environment]::Is64BitOperatingSystem) { throw 'The Local Hub needs 64-bit Windows 10 or 11.' }
  foreach ($line in Get-Content (Join-Path $source 'files.sha256')) {
    $hash, $name = $line -split '  ', 2
    if ((Get-FileHash (Join-Path $source $name) -Algorithm SHA256).Hash -ne $hash) { throw "The setup file is damaged ($name). Download it again." }
  }

  # An earlier update was cut off between its two renames.
  if (-not (Test-Path $app) -and (Test-Path $before)) { Move-Folder $before $app }
  $isUpdate = Test-Path $hub
  if ($isUpdate) {
    $has = (Invoke-Hub 'version') -as [version]
    $brings = (& (Join-Path $source 'node.exe') --no-warnings (Join-Path $source 'hub.cjs') version) -as [version]
    if ($has -and $brings -lt $has) { throw "Version $has is installed, and this setup brings the older version $brings. Nothing was changed." }
  }

  # The new program is complete on the disk before the old one stops. The data folder is never touched.
  if (Test-Path $next) { Remove-Item -Recurse -Force $next }
  New-Item -ItemType Directory -Force -Path $next | Out-Null
  foreach ($name in 'node.exe', 'hub.cjs', 'TableOS Local Hub.cmd', 'uninstall.ps1', 'README.txt', 'LICENSE-node.txt') { Copy-Item -Force (Join-Path $source $name) $next }

  if ($isUpdate) {
    $wasRunning = [bool](Get-HubProcess)
    if ($wasRunning) { [void](Invoke-Hub 'backup'); Stop-Hub }
    if (Test-Path $before) { Remove-Item -Recurse -Force $before }
    Move-Folder $app $before
  } elseif (Test-Path $app) { Remove-Item -Recurse -Force $app }
  Move-Folder $next $app
  if (Test-Path $before) { Remove-Item -Recurse -Force $before -ErrorAction SilentlyContinue }
} catch {
  $reason = $_.Exception.Message
  if (-not (Test-Path $app) -and (Test-Path $before)) { try { Move-Folder $before $app } catch { $reason += " The earlier version is in $before." } }
  if (Test-Path $next) { Remove-Item -Recurse -Force $next -ErrorAction SilentlyContinue }
  if ($wasRunning -and (Test-Path $hub) -and -not (Get-HubProcess)) { [void](Invoke-Hub 'start') }
  Say "The Local Hub was not installed.`n`n$reason"
  exit 1
}

# The program is in place. What follows is convenience, and a problem with it is told without undoing the installation.
if (-not $NoShortcuts) {
  try {
    $shell = New-Object -ComObject WScript.Shell
    $menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'TableOS Local Hub'
    New-Item -ItemType Directory -Force -Path $menu | Out-Null
    $remove = "-NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $app 'uninstall.ps1')`""
    $entries = @(
      @('TableOS Local Hub', $launcher, 'open'),
      @('Restart the Local Hub', $launcher, 'restart'),
      @('Stop the Local Hub', $launcher, 'stop'),
      @('Uninstall the Local Hub', 'powershell.exe', $remove)
    )
    foreach ($entry in $entries) {
      $link = $shell.CreateShortcut((Join-Path $menu "$($entry[0]).lnk"))
      $link.TargetPath = $entry[1]; $link.Arguments = $entry[2]; $link.WorkingDirectory = $app; $link.WindowStyle = 7
      $link.Save()
    }
    $listed = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\TableOS Local Hub'
    New-Item -Force -Path $listed | Out-Null
    foreach ($value in @{ DisplayName = 'TableOS Local Hub'; DisplayVersion = (Invoke-Hub 'version'); Publisher = 'TableOS'; InstallLocation = $Folder; UninstallString = "powershell.exe $remove" }.GetEnumerator()) { Set-ItemProperty -Path $listed -Name $value.Key -Value $value.Value }
    Set-ItemProperty -Path $listed -Name NoModify -Value 1 -Type DWord
    Set-ItemProperty -Path $listed -Name NoRepair -Value 1 -Type DWord

    $startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'TableOS Local Hub.vbs'
    if ((Test-Path $startup) -or (Ask 'Start the Local Hub by itself whenever you sign in to Windows?')) {
      Set-Content -Path $startup -Encoding Unicode -Value "CreateObject(""WScript.Shell"").Run """"""$launcher"""" start"", 0, False"
    }
  } catch { Say "The Local Hub is installed, but a shortcut could not be made: $($_.Exception.Message)" }
}

# One rule, for this program, on private networks only. Windows asks for an administrator, and "No" is a fine answer: Windows then asks by itself later.
$isAllowed = Get-NetFirewallRule -DisplayName 'TableOS Local Hub' -ErrorAction SilentlyContinue | Get-NetFirewallApplicationFilter | Where-Object { $_.Program -eq $node }
if (-not $isAllowed -and (Ask "Let phones, tills and kitchen screens in your own network reach the Hub?`n`nThis adds one Windows firewall rule for this program, on private networks only. Windows asks for an administrator.")) {
  $rule = "Remove-NetFirewallRule -DisplayName 'TableOS Local Hub' -ErrorAction SilentlyContinue; New-NetFirewallRule -DisplayName 'TableOS Local Hub' -Direction Inbound -Action Allow -Program '$($node -replace "'", "''")' -Protocol TCP -LocalPort 7443 -Profile Private,Domain -RemoteAddress LocalSubnet | Out-Null"
  try { Start-Process powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile', '-EncodedCommand', ([Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($rule))) } catch { Say 'The firewall was not changed. If Windows asks later, allow private networks.' }
}

if (-not $NoStart) { if ($Quiet) { Invoke-Hub 'start' } else { [void](Invoke-Hub 'open') } }
if ($Quiet) { Write-Output "Installed $(Invoke-Hub 'version') in $app" }
exit 0
